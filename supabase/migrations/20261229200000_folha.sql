-- ============================================================================
-- Vínculo da equipe e folha de pagamento (specs 0006 e 0007)
--
-- Voluntário ou remunerado não muda o que a pessoa enxerga. A folha lança uma
-- despesa por colaborador e por mês no financeiro; pagar é o de sempre, lá.
-- Salário em centavo inteiro, visível só para o financeiro.
-- ============================================================================

create type vinculo_da_equipe as enum ('voluntario', 'remunerado');

create table vinculos_da_equipe (
  perfil_id uuid primary key references perfis (id) on delete cascade,
  vinculo vinculo_da_equipe not null
);

-- quem recebe pode não ter acesso ao portal; por isso perfil_id é opcional
create table fin_colaboradores (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid unique references perfis (id) on delete set null,
  nome text not null check (length(trim(nome)) between 1 and 120),
  funcao text check (length(funcao) <= 80),
  salario bigint not null check (salario > 0),
  dia_pagamento integer not null check (dia_pagamento between 1 and 28),
  ativo boolean not null default true
);

create table fin_folha (
  colaborador_id uuid not null references fin_colaboradores (id),
  competencia date not null check (extract(day from competencia) = 1),
  lancamento_id uuid not null references fin_lancamentos (id) on delete cascade,
  primary key (colaborador_id, competencia)
);

alter table vinculos_da_equipe enable row level security;
alter table fin_colaboradores enable row level security;
alter table fin_folha enable row level security;

create policy vinculos_leitura on vinculos_da_equipe
  for select to authenticated
  using (e_admin() or e_do_financeiro() or perfil_id = auth.uid());
create policy vinculos_escrita on vinculos_da_equipe
  for all to authenticated using (e_admin()) with check (e_admin());

create policy colaboradores_financeiro on fin_colaboradores
  for all to authenticated using (e_do_financeiro()) with check (e_do_financeiro());
create policy folha_financeiro on fin_folha
  for all to authenticated using (e_do_financeiro()) with check (e_do_financeiro());

grant select, insert, update on vinculos_da_equipe, fin_colaboradores, fin_folha to authenticated;

-- Lança o mês. Quem já foi lançado fica como está; se o lançamento foi
-- excluído, volta a ser gerado. Devolve quantos entraram.
create or replace function fin_gerar_folha(p_mes date)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  mes date := date_trunc('month', p_mes)::date;
  categoria uuid;
  c fin_colaboradores%rowtype;
  novo uuid;
  total integer := 0;
begin
  if not e_do_financeiro() then
    raise exception 'Sem acesso ao financeiro.' using errcode = '42501';
  end if;
  -- dois cliques ao mesmo tempo não pagam duas vezes
  perform pg_advisory_xact_lock(hashtext('fin_gerar_folha'));

  select id into categoria from fin_categorias
   where nome = 'Pessoal e encargos' and tipo = 'despesa';
  if categoria is null then
    raise exception 'Crie a categoria de despesa "Pessoal e encargos".';
  end if;

  for c in
    select * from fin_colaboradores col
     where col.ativo
       and not exists (
         select 1 from vinculos_da_equipe v
          where v.perfil_id = col.perfil_id and v.vinculo = 'voluntario')
       and not exists (
         select 1 from fin_folha f
           join fin_lancamentos l on l.id = f.lancamento_id and l.excluido_em is null
          where f.colaborador_id = col.id and f.competencia = mes)
     order by col.nome
  loop
    novo := gen_random_uuid();
    insert into fin_lancamentos (id, tipo, descricao, valor, data, vencimento, categoria_id)
    values (novo, 'despesa', left('Salário de ' || c.nome || ' (' || to_char(mes, 'MM/YYYY') || ')', 160),
            c.salario, mes + (c.dia_pagamento - 1), mes + (c.dia_pagamento - 1), categoria);
    insert into fin_folha (colaborador_id, competencia, lancamento_id) values (c.id, mes, novo)
      on conflict (colaborador_id, competencia) do update set lancamento_id = excluded.lancamento_id;
    total := total + 1;
  end loop;

  return total;
end;
$$;

revoke execute on function fin_gerar_folha(date) from public;
grant execute on function fin_gerar_folha(date) to authenticated;

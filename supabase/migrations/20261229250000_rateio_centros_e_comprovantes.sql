-- ============================================================================
-- Financeiro (spec 0007): centros de custo, rateio, comprovantes e importação
-- de planilha de outro sistema.
--
-- Centro de custo é uma área ou atividade, um acampamento ou uma campanha. Um
-- lançamento tem um só centro, nas colunas dele, ou é rateado em fin_rateios.
-- ============================================================================

set lock_timeout = '10s';
set statement_timeout = '60s';

create table fin_campanhas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) between 1 and 120),
  ativo boolean not null default true
);

alter table fin_lancamentos
  add column acampamento_id uuid references acampamentos (id) on delete set null,
  add column campanha_id uuid references fin_campanhas (id),
  add constraint um_centro_so check (num_nonnulls(area_id, acampamento_id, campanha_id) <= 1);

-- parte sem centro nenhum é do instituto
create table fin_rateios (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references fin_lancamentos (id) on delete cascade,
  area_id uuid references areas (id) on delete set null,
  acampamento_id uuid references acampamentos (id) on delete set null,
  campanha_id uuid references fin_campanhas (id),
  valor bigint not null check (valor > 0),
  constraint um_centro_por_parte check (num_nonnulls(area_id, acampamento_id, campanha_id) <= 1)
);

create index fin_rateios_lancamento_idx on fin_rateios (lancamento_id);

create table fin_comprovantes (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references fin_lancamentos (id) on delete cascade,
  nome_arquivo text not null check (length(trim(nome_arquivo)) between 1 and 200),
  -- objeto no bucket privado 'arquivos'
  caminho text not null unique,
  enviado_por uuid default auth.uid() references perfis (id) on delete set null,
  enviado_em timestamptz not null default now(),
  excluido_em timestamptz
);

create index fin_comprovantes_lancamento_idx on fin_comprovantes (lancamento_id) where excluido_em is null;

do $$
declare t text;
begin
  foreach t in array array['fin_campanhas', 'fin_rateios', 'fin_comprovantes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (e_do_financeiro())', t || '_le', t);
    execute format('create policy %I on %I for insert to authenticated with check (e_do_financeiro())', t || '_cria', t);
    execute format('create policy %I on %I for update to authenticated using (e_do_financeiro()) with check (e_do_financeiro())', t || '_muda', t);
    execute format('grant select, insert, update on %I to authenticated', t);
  end loop;
end $$;

-- o rateio é trocado inteiro quando o lançamento muda
create policy fin_rateios_refaz on fin_rateios
  for delete to authenticated using (e_do_financeiro());
grant delete on fin_rateios to authenticated;

-- rateio de um valor antigo não vale para o novo
create or replace function desfazer_rateio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from fin_rateios where lancamento_id = new.id;
  return new;
end;
$$;

create trigger fin_lancamentos_rateio
  after update of valor on fin_lancamentos
  for each row when (new.valor is distinct from old.valor)
  execute function desfazer_rateio();

-- Troca o rateio dos lançamentos dados. Tudo ou nada: cada um precisa fechar
-- exatamente com o seu valor.
create or replace function fin_ratear(p_lancamentos uuid[], p_partes jsonb)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if not e_do_financeiro() then
    raise exception 'Sem acesso ao financeiro.' using errcode = '42501';
  end if;

  delete from fin_rateios where lancamento_id = any (p_lancamentos);

  insert into fin_rateios (lancamento_id, area_id, acampamento_id, campanha_id, valor)
  select p.lancamento_id, p.area_id, p.acampamento_id, p.campanha_id, p.valor
    from jsonb_to_recordset(p_partes) as p (
      lancamento_id uuid, area_id uuid, acampamento_id uuid, campanha_id uuid, valor bigint)
   where p.lancamento_id = any (p_lancamentos);

  if exists (
    select 1
      from fin_lancamentos l
      join fin_rateios r on r.lancamento_id = l.id
     where l.id = any (p_lancamentos)
     group by l.id, l.valor
    having sum(r.valor) <> l.valor
  ) then
    raise exception 'rateio: a soma das partes precisa ser igual ao valor.';
  end if;

  update fin_lancamentos l
     set area_id = null, acampamento_id = null, campanha_id = null
   where l.id = any (p_lancamentos)
     and exists (select 1 from fin_rateios r where r.lancamento_id = l.id);
end;
$$;

-- a visão lista as colunas na criação, então é refeita para ganhar as novas
drop view fin_extrato;
create view fin_extrato with (security_invoker = true) as
select l.*,
       coalesce(l.pago_em, p.pago_em) as quitado_em
  from fin_lancamentos l
  left join fin_pagamentos_de_fatura p
    on p.cartao_id = l.cartao_id and p.fatura_mes = l.fatura_mes
 where l.excluido_em is null;
grant select on fin_extrato to authenticated;

-- uma linha por centro: é daqui que sai quanto cada um gastou e recebeu
create view fin_por_centro with (security_invoker = true) as
select e.id as lancamento_id, e.tipo, e.vencimento, e.quitado_em,
       case when r.id is null then e.area_id else r.area_id end as area_id,
       case when r.id is null then e.acampamento_id else r.acampamento_id end as acampamento_id,
       case when r.id is null then e.campanha_id else r.campanha_id end as campanha_id,
       coalesce(r.valor, e.valor) as valor
  from fin_extrato e
  left join fin_rateios r on r.lancamento_id = e.id;
grant select on fin_por_centro to authenticated;

-- ----------------------------------------------------------------------------
-- Planilha de outro sistema
-- ----------------------------------------------------------------------------
create unique index fin_lancamentos_planilha_idx on fin_lancamentos (importado_id)
  where importado_id like 'planilha|%' and excluido_em is null;

-- Cria o que falta de categoria e de fornecedor ou doador, e os lançamentos.
-- Linha que já entrou fica de fora. Devolve quantas entraram.
create or replace function fin_importar_planilha(p_linhas jsonb)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  criados integer;
begin
  if not e_do_financeiro() then
    raise exception 'Sem acesso ao financeiro.' using errcode = '42501';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_linhas) as n (importado_id text)
     where n.importado_id is null or n.importado_id not like 'planilha|%'
  ) then
    raise exception 'planilha: linha sem identificação.';
  end if;

  insert into fin_categorias (nome, tipo)
  select distinct on (lower(n.categoria), n.tipo) n.categoria, n.tipo
    from jsonb_to_recordset(p_linhas) as n (tipo tipo_de_lancamento, categoria text)
   where not exists (
     select 1 from fin_categorias c where c.tipo = n.tipo and lower(c.nome) = lower(n.categoria));

  insert into fin_parceiros (nome, tipo)
  select distinct on (lower(x.parceiro), x.quem) x.parceiro, x.quem
    from (
      select n.parceiro,
             (case when n.tipo = 'receita' then 'doador' else 'fornecedor' end)::tipo_de_parceiro as quem
        from jsonb_to_recordset(p_linhas) as n (tipo tipo_de_lancamento, parceiro text)
       where n.parceiro is not null
    ) x
   where not exists (
     select 1 from fin_parceiros f where f.tipo = x.quem and lower(f.nome) = lower(x.parceiro));

  insert into fin_lancamentos
    (tipo, descricao, valor, data, vencimento, pago_em, conta_id, categoria_id, parceiro_id, importado_id)
  select n.tipo, n.descricao, n.valor, n.data, n.data, n.pago_em, n.conta_id,
    (select c.id from fin_categorias c
      where c.tipo = n.tipo and lower(c.nome) = lower(n.categoria) order by c.ativo desc limit 1),
    (select f.id from fin_parceiros f
      where f.tipo = (case when n.tipo = 'receita' then 'doador' else 'fornecedor' end)::tipo_de_parceiro
        and lower(f.nome) = lower(n.parceiro) order by f.ativo desc limit 1),
    n.importado_id
    from jsonb_to_recordset(p_linhas) as n (
      tipo tipo_de_lancamento, descricao text, valor bigint, data date, pago_em date,
      conta_id uuid, categoria text, parceiro text, importado_id text)
   where not exists (
     select 1 from fin_lancamentos l
      where l.importado_id = n.importado_id and l.excluido_em is null);
  get diagnostics criados = row_count;

  return criados;
end;
$$;

revoke execute on function desfazer_rateio() from public;
revoke execute on function fin_ratear(uuid[], jsonb), fin_importar_planilha(jsonb) from public;
grant execute on function fin_ratear(uuid[], jsonb), fin_importar_planilha(jsonb) to authenticated;

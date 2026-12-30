-- ============================================================================
-- Extrato do banco e relatórios do contador (spec 0007).
--
-- O arquivo fica no bucket privado 'arquivos'; aqui só o registro. Não se
-- apaga: ganha excluido_em. Só o financeiro enxerga.
-- ============================================================================

create table fin_extratos_bancarios (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references fin_contas (id),
  mes date not null check (extract(day from mes) = 1),
  nome_arquivo text not null check (length(trim(nome_arquivo)) between 1 and 200),
  caminho text not null unique,
  enviado_por uuid default auth.uid() references perfis (id) on delete set null,
  enviado_em timestamptz not null default now(),
  excluido_em timestamptz
);

create index fin_extratos_bancarios_mes_idx on fin_extratos_bancarios (mes) where excluido_em is null;

alter table fin_extratos_bancarios enable row level security;

create policy fin_extratos_bancarios_le on fin_extratos_bancarios
  for select to authenticated using (e_do_financeiro());
create policy fin_extratos_bancarios_cria on fin_extratos_bancarios
  for insert to authenticated with check (e_do_financeiro());
create policy fin_extratos_bancarios_muda on fin_extratos_bancarios
  for update to authenticated using (e_do_financeiro()) with check (e_do_financeiro());
grant select, insert, update on fin_extratos_bancarios to authenticated;

-- O que entrou e saiu de cada conta no mês, pelo dia em que o dinheiro se
-- mexeu: é o que se confere contra o extrato do banco.
create or replace function fin_caixa_do_mes(p_mes date)
returns table (conta_id uuid, saldo_inicial bigint, entradas bigint, saidas bigint, saldo_final bigint)
language sql
stable
set search_path = public, pg_temp
as $$
  with movimentos (conta_id, dia, valor) as (
    select l.conta_id, l.pago_em, case when l.tipo = 'receita' then l.valor else -l.valor end
      from fin_lancamentos l
     where l.pago_em is not null and l.excluido_em is null
    union all
    select p.conta_id, p.pago_em, -p.valor from fin_pagamentos_de_fatura p
    union all
    select t.para_conta_id, t.data, t.valor from fin_transferencias t where t.excluido_em is null
    union all
    select t.de_conta_id, t.data, -t.valor from fin_transferencias t where t.excluido_em is null
  ),
  periodo as (
    select date_trunc('month', p_mes)::date as inicio,
           (date_trunc('month', p_mes) + interval '1 month')::date as fim
  )
  select c.id,
    (c.saldo_inicial + coalesce(sum(m.valor) filter (where m.dia < p.inicio), 0))::bigint,
    coalesce(sum(m.valor) filter (where m.dia >= p.inicio and m.dia < p.fim and m.valor > 0), 0)::bigint,
    coalesce(-sum(m.valor) filter (where m.dia >= p.inicio and m.dia < p.fim and m.valor < 0), 0)::bigint,
    (c.saldo_inicial + coalesce(sum(m.valor) filter (where m.dia < p.fim), 0))::bigint
  from fin_contas c
  cross join periodo p
  left join movimentos m on m.conta_id = c.id
  group by c.id, c.saldo_inicial, p.inicio, p.fim;
$$;

-- Total por categoria do que foi de fato pago ou recebido no mês.
create or replace function fin_categorias_no_caixa(p_mes date)
returns table (tipo tipo_de_lancamento, categoria text, total bigint)
language sql
stable
set search_path = public, pg_temp
as $$
  select e.tipo, c.nome, sum(e.valor)::bigint
    from fin_extrato e
    join fin_categorias c on c.id = e.categoria_id
   where e.quitado_em >= date_trunc('month', p_mes)
     and e.quitado_em < date_trunc('month', p_mes) + interval '1 month'
   group by e.tipo, c.nome
   order by e.tipo, c.nome;
$$;

revoke execute on function fin_caixa_do_mes(date), fin_categorias_no_caixa(date) from public;
grant execute on function fin_caixa_do_mes(date), fin_categorias_no_caixa(date) to authenticated;

-- ============================================================================
-- Financeiro (spec 0007): contas, cartões, categorias, fornecedores e
-- doadores, verbas e lançamentos.
--
-- Dinheiro é sempre centavo inteiro. Lançamento não é apagado: ganha
-- excluido_em. Só administrador e quem for marcado como financeiro enxerga.
-- ============================================================================

alter table perfis add column financeiro boolean not null default false;

-- a marca de financeiro, como as outras, só o administrador dá
create or replace function impedir_autopromocao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if e_admin() then
    return new;
  end if;

  if new.is_admin is distinct from old.is_admin then
    raise exception 'Apenas administrador altera privilégio de administrador.';
  end if;

  if new.ativo is distinct from old.ativo then
    raise exception 'Apenas administrador ativa ou desativa uma conta.';
  end if;

  if new.financeiro is distinct from old.financeiro then
    raise exception 'Apenas administrador libera o financeiro.';
  end if;

  return new;
end;
$$;

create or replace function e_do_financeiro()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select p.ativo and (p.is_admin or p.financeiro) from perfis p where p.id = auth.uid()),
    false
  );
$$;

create type tipo_de_lancamento as enum ('receita', 'despesa');
create type tipo_de_conta as enum ('banco', 'caixa');
create type tipo_de_parceiro as enum ('fornecedor', 'doador');

create table fin_contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo tipo_de_conta not null default 'banco',
  saldo_inicial bigint not null default 0,
  ativo boolean not null default true
);

create table fin_cartoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  dia_fechamento integer not null check (dia_fechamento between 1 and 28),
  dia_vencimento integer not null check (dia_vencimento between 1 and 28),
  limite bigint check (limite >= 0),
  ativo boolean not null default true
);

create table fin_categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo tipo_de_lancamento not null,
  ativo boolean not null default true,
  unique (nome, tipo),
  unique (id, tipo)
);

create table fin_parceiros (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  tipo tipo_de_parceiro not null,
  contato text check (length(contato) <= 160),
  ativo boolean not null default true
);

-- verba carimbada: dinheiro que só pode ser gasto naquilo
create table fin_verbas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  financiador text check (length(financiador) <= 120),
  valor_previsto bigint check (valor_previsto >= 0),
  inicio date,
  fim date,
  ativo boolean not null default true,
  check (fim is null or inicio is null or fim >= inicio)
);

create table fin_lancamentos (
  id uuid primary key default gen_random_uuid(),
  tipo tipo_de_lancamento not null,
  descricao text not null check (length(trim(descricao)) between 1 and 160),
  valor bigint not null check (valor > 0),
  -- data do vencimento, ou da compra quando é no cartão
  data date not null,
  -- quando o dinheiro sai ou entra; preenchido pelo gatilho
  vencimento date not null,
  pago_em date,
  conta_id uuid references fin_contas (id),
  cartao_id uuid references fin_cartoes (id),
  fatura_mes date,
  categoria_id uuid not null,
  parceiro_id uuid references fin_parceiros (id),
  verba_id uuid references fin_verbas (id),
  area_id uuid references areas (id) on delete set null,
  -- parcelas e repetições do mesmo lançamento
  grupo_id uuid,
  parcela integer,
  parcelas integer,
  criado_por uuid references perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  excluido_em timestamptz,
  excluido_por uuid references perfis (id) on delete set null,
  -- a categoria tem de ser do mesmo tipo
  foreign key (categoria_id, tipo) references fin_categorias (id, tipo),
  constraint cartao_so_em_despesa check (
    cartao_id is null or (tipo = 'despesa' and conta_id is null and pago_em is null)
  ),
  constraint quitado_tem_conta check (pago_em is null or conta_id is not null)
);

create index fin_lancamentos_vencimento_idx on fin_lancamentos (vencimento) where excluido_em is null;
create index fin_lancamentos_fatura_idx on fin_lancamentos (cartao_id, fatura_mes);
create index fin_lancamentos_verba_idx on fin_lancamentos (verba_id);

create table fin_pagamentos_de_fatura (
  cartao_id uuid not null references fin_cartoes (id),
  fatura_mes date not null,
  conta_id uuid not null references fin_contas (id),
  pago_em date not null,
  valor bigint not null check (valor > 0),
  primary key (cartao_id, fatura_mes)
);

create table fin_transferencias (
  id uuid primary key default gen_random_uuid(),
  de_conta_id uuid not null references fin_contas (id),
  para_conta_id uuid not null references fin_contas (id),
  valor bigint not null check (valor > 0),
  data date not null,
  criado_por uuid default auth.uid() references perfis (id) on delete set null,
  excluido_em timestamptz,
  check (de_conta_id <> para_conta_id)
);

-- calcula vencimento e fatura, e protege fatura já paga
create or replace function preparar_lancamento()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c fin_cartoes%rowtype;
  muda_dinheiro boolean;
begin
  muda_dinheiro := tg_op = 'INSERT'
    or (new.valor, new.data, new.cartao_id, new.tipo, new.excluido_em)
       is distinct from (old.valor, old.data, old.cartao_id, old.tipo, old.excluido_em);

  if tg_op = 'INSERT' then
    new.criado_por := auth.uid();
    new.criado_em := now();
  else
    new.criado_por := case when new.criado_por is null then null else old.criado_por end;
    if new.excluido_em is not null and old.excluido_em is null then
      new.excluido_por := auth.uid();
    end if;
  end if;

  if not muda_dinheiro then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.cartao_id is not null and exists (
    select 1 from fin_pagamentos_de_fatura p
     where p.cartao_id = old.cartao_id and p.fatura_mes = old.fatura_mes
  ) then
    raise exception 'A fatura deste lançamento já foi paga.';
  end if;

  if new.cartao_id is null then
    new.fatura_mes := null;
    new.vencimento := new.data;
    return new;
  end if;

  select * into c from fin_cartoes where id = new.cartao_id;

  -- compra depois do fechamento cai na fatura seguinte
  new.fatura_mes := (date_trunc('month', new.data)
    + case when extract(day from new.data) > c.dia_fechamento then interval '1 month'
           else interval '0' end)::date;
  -- vencimento antes do fechamento, no calendário, é no mês seguinte
  new.vencimento := (new.fatura_mes
    + case when c.dia_vencimento > c.dia_fechamento then interval '0'
           else interval '1 month' end)::date + (c.dia_vencimento - 1);

  if exists (
    select 1 from fin_pagamentos_de_fatura p
     where p.cartao_id = new.cartao_id and p.fatura_mes = new.fatura_mes
  ) and new.excluido_em is null then
    raise exception 'A fatura deste mês já foi paga.';
  end if;

  return new;
end;
$$;

create trigger fin_lancamentos_preparo
  before insert or update on fin_lancamentos
  for each row execute function preparar_lancamento();

create view fin_extrato with (security_invoker = true) as
select l.*,
       coalesce(l.pago_em, p.pago_em) as quitado_em
  from fin_lancamentos l
  left join fin_pagamentos_de_fatura p
    on p.cartao_id = l.cartao_id and p.fatura_mes = l.fatura_mes
 where l.excluido_em is null;

-- As somas saem do banco, e não da tela, para não dependerem de quantas linhas
-- a API devolve. Todas rodam com a permissão de quem chama.
create or replace function fin_saldos()
returns table (conta_id uuid, saldo bigint)
language sql
stable
set search_path = public, pg_temp
as $$
  select c.id,
    (c.saldo_inicial
      + coalesce((select sum(case when l.tipo = 'receita' then l.valor else -l.valor end)
                    from fin_lancamentos l
                   where l.conta_id = c.id and l.pago_em is not null and l.excluido_em is null), 0)
      - coalesce((select sum(p.valor) from fin_pagamentos_de_fatura p where p.conta_id = c.id), 0)
      + coalesce((select sum(t.valor) from fin_transferencias t
                   where t.para_conta_id = c.id and t.excluido_em is null), 0)
      - coalesce((select sum(t.valor) from fin_transferencias t
                   where t.de_conta_id = c.id and t.excluido_em is null), 0))::bigint
  from fin_contas c;
$$;

create or replace function fin_resumo_do_mes(p_mes date)
returns table (tipo tipo_de_lancamento, categoria text, quitado boolean, total bigint)
language sql
stable
set search_path = public, pg_temp
as $$
  select e.tipo, c.nome, e.quitado_em is not null, sum(e.valor)::bigint
    from fin_extrato e
    join fin_categorias c on c.id = e.categoria_id
   where e.vencimento >= date_trunc('month', p_mes)
     and e.vencimento < date_trunc('month', p_mes) + interval '1 month'
   group by 1, 2, 3;
$$;

create or replace function fin_faturas()
returns table (cartao_id uuid, fatura_mes date, vencimento date, total bigint, pago_em date)
language sql
stable
set search_path = public, pg_temp
as $$
  select l.cartao_id, l.fatura_mes, max(l.vencimento), sum(l.valor)::bigint, p.pago_em
    from fin_lancamentos l
    left join fin_pagamentos_de_fatura p
      on p.cartao_id = l.cartao_id and p.fatura_mes = l.fatura_mes
   where l.cartao_id is not null and l.excluido_em is null
   group by l.cartao_id, l.fatura_mes, p.pago_em;
$$;

create or replace function fin_resumo_de_verbas()
returns table (verba_id uuid, recebido bigint, a_receber bigint, gasto bigint, comprometido bigint)
language sql
stable
set search_path = public, pg_temp
as $$
  select v.id,
    coalesce(sum(e.valor) filter (where e.tipo = 'receita' and e.quitado_em is not null), 0)::bigint,
    coalesce(sum(e.valor) filter (where e.tipo = 'receita' and e.quitado_em is null), 0)::bigint,
    coalesce(sum(e.valor) filter (where e.tipo = 'despesa' and e.quitado_em is not null), 0)::bigint,
    coalesce(sum(e.valor) filter (where e.tipo = 'despesa' and e.quitado_em is null), 0)::bigint
  from fin_verbas v
  left join fin_extrato e on e.verba_id = v.id
  group by v.id;
$$;

-- o valor pago é o que o banco soma, e não o que a tela mandar
create or replace function fin_pagar_fatura(p_cartao uuid, p_mes date, p_conta uuid, p_data date)
returns bigint
language plpgsql
set search_path = public, pg_temp
as $$
declare
  total bigint;
begin
  select sum(valor) into total
    from fin_lancamentos
   where cartao_id = p_cartao and fatura_mes = p_mes and excluido_em is null;

  if total is null then
    raise exception 'Fatura sem lançamentos.';
  end if;

  insert into fin_pagamentos_de_fatura (cartao_id, fatura_mes, conta_id, pago_em, valor)
  values (p_cartao, p_mes, p_conta, p_data, total);

  return total;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'fin_contas', 'fin_cartoes', 'fin_categorias', 'fin_parceiros', 'fin_verbas',
    'fin_lancamentos', 'fin_pagamentos_de_fatura', 'fin_transferencias'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (e_do_financeiro())', t || '_le', t);
    execute format('create policy %I on %I for insert to authenticated with check (e_do_financeiro())', t || '_cria', t);
    execute format('create policy %I on %I for update to authenticated using (e_do_financeiro()) with check (e_do_financeiro())', t || '_muda', t);
    execute format('grant select, insert, update on %I to authenticated', t);
  end loop;
end $$;

-- o único que se apaga: desfazer um pagamento de fatura marcado por engano
create policy fin_pagamentos_de_fatura_desfaz on fin_pagamentos_de_fatura
  for delete to authenticated using (e_do_financeiro());
grant delete on fin_pagamentos_de_fatura to authenticated;

grant select on fin_extrato to authenticated;

revoke execute on function preparar_lancamento() from public;
revoke execute on function e_do_financeiro(), fin_saldos(), fin_resumo_do_mes(date), fin_faturas(),
  fin_resumo_de_verbas(), fin_pagar_fatura(uuid, date, uuid, date) from public;
grant execute on function e_do_financeiro(), fin_saldos(), fin_resumo_do_mes(date), fin_faturas(),
  fin_resumo_de_verbas(), fin_pagar_fatura(uuid, date, uuid, date) to authenticated;

insert into fin_categorias (tipo, nome)
select 'receita', unnest(array[
  'Doações de pessoas', 'Doações de empresas', 'Editais e convênios',
  'Eventos e campanhas', 'Bazar e vendas', 'Rendimentos', 'Outras receitas'
]);

insert into fin_categorias (tipo, nome)
select 'despesa', unnest(array[
  'Alimentação', 'Material pedagógico', 'Material esportivo e cultural', 'Uniformes',
  'Transporte', 'Acampamentos e passeios', 'Aluguel e contas da sede', 'Manutenção',
  'Pessoal e encargos', 'Serviços de terceiros', 'Tarifas bancárias', 'Outras despesas'
]);

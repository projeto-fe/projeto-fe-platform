-- ============================================================================
-- Famílias, moedas Fé e mercadinho (spec 0006, fase 6)
--
-- O saldo não é gravado: é a soma dos pontos das crianças da família menos o que
-- a família já gastou (1 ponto = 1 moeda). Ponto negativo deixa o saldo negativo
-- e os próximos pontos pagam a diferença. Gastar moeda não mexe no ranking.
-- ============================================================================

create table familias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  observacao text check (length(observacao) <= 500),
  criado_em timestamptz not null default now()
);

-- quem mora na casa além das crianças cadastradas
create table familia_membros (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  parentesco text not null check (length(trim(parentesco)) between 1 and 40),
  data_nascimento date,
  telefone text check (length(telefone) <= 20)
);

create table familia_criancas (
  crianca_id uuid primary key references criancas (id) on delete cascade,
  familia_id uuid not null references familias (id) on delete cascade
);

create table produtos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  preco integer not null check (preco > 0),
  estoque integer not null default 0 check (estoque >= 0),
  ativo boolean not null default true
);

create table compras (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias (id) on delete restrict,
  total integer not null check (total > 0),
  registrado_por uuid references perfis (id) on delete set null,
  registrado_em timestamptz not null default now()
);

-- nome e preço são copiados: mudar o item não reescreve a compra antiga
create table compra_itens (
  compra_id uuid not null references compras (id) on delete cascade,
  produto_id uuid not null references produtos (id) on delete restrict,
  nome text not null,
  preco integer not null,
  quantidade integer not null check (quantidade > 0),
  primary key (compra_id, produto_id)
);

create index familia_membros_familia_idx on familia_membros (familia_id);
create index familia_criancas_familia_idx on familia_criancas (familia_id);
create index compras_familia_idx on compras (familia_id);

alter table familias enable row level security;
alter table familia_membros enable row level security;
alter table familia_criancas enable row level security;
alter table produtos enable row level security;
alter table compras enable row level security;
alter table compra_itens enable row level security;

create policy familias_gestao on familias
  for all to authenticated using (e_da_gestao()) with check (e_da_gestao());
create policy membros_gestao on familia_membros
  for all to authenticated using (e_da_gestao()) with check (e_da_gestao());
create policy familia_criancas_gestao on familia_criancas
  for all to authenticated using (e_da_gestao()) with check (e_da_gestao());
create policy produtos_gestao on produtos
  for all to authenticated using (e_da_gestao()) with check (e_da_gestao());
create policy compras_leitura on compras
  for select to authenticated using (e_da_gestao());
create policy compra_itens_leitura on compra_itens
  for select to authenticated using (e_da_gestao());

grant select, insert, update, delete on familias, familia_membros, familia_criancas, produtos
  to authenticated;
-- compra só entra e sai pelas funções abaixo, que conferem saldo e estoque
grant select on compras, compra_itens to authenticated;

create view saldos_das_familias with (security_invoker = true) as
  select
    f.id as familia_id,
    coalesce((
      select sum(e.valor_aplicado)
        from familia_criancas fc
        join pontuacao_eventos e on e.crianca_id = fc.crianca_id
       where fc.familia_id = f.id), 0)::integer
    - coalesce((select sum(c.total) from compras c where c.familia_id = f.id), 0)::integer as saldo
  from familias f;

grant select on saldos_das_familias to authenticated;

-- p_itens: [{"produto_id": "...", "quantidade": 2}]
create or replace function registrar_compra(p_familia uuid, p_itens jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  nova uuid := gen_random_uuid();
  soma integer := 0;
  disponivel integer;
  item record;
  produto produtos%rowtype;
begin
  if not e_da_gestao() then
    raise exception 'Só a coordenação registra compras.' using errcode = '42501';
  end if;

  -- trava a família: duas compras ao mesmo tempo não gastam o mesmo saldo
  perform 1 from familias where id = p_familia for update;
  if not found then
    raise exception 'Família não encontrada.';
  end if;

  insert into compras (id, familia_id, total, registrado_por)
  values (nova, p_familia, 1, auth.uid());

  for item in
    select (i ->> 'produto_id')::uuid as produto_id, sum((i ->> 'quantidade')::integer)::integer as quantidade
      from jsonb_array_elements(p_itens) i
     group by 1
     order by 1
  loop
    select * into produto from produtos where id = item.produto_id and ativo for update;
    if not found then
      raise exception 'Item fora do mercadinho.';
    end if;
    if item.quantidade < 1 or item.quantidade > produto.estoque then
      raise exception 'Estoque insuficiente de %.', produto.nome;
    end if;
    update produtos set estoque = estoque - item.quantidade where id = produto.id;
    insert into compra_itens values (nova, produto.id, produto.nome, produto.preco, item.quantidade);
    soma := soma + produto.preco * item.quantidade;
  end loop;

  if soma = 0 then
    raise exception 'Escolha ao menos um item.';
  end if;

  -- o saldo ainda conta o total provisório de 1 desta compra
  select saldo + 1 into disponivel from saldos_das_familias where familia_id = p_familia;
  if soma > disponivel then
    raise exception 'Saldo insuficiente: a família tem % moedas.', disponivel;
  end if;

  update compras set total = soma where id = nova;
  return nova;
end;
$$;

create or replace function cancelar_compra(p_compra uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not e_da_gestao() then
    raise exception 'Só a coordenação cancela compras.' using errcode = '42501';
  end if;
  perform 1 from compras where id = p_compra for update;
  if not found then
    return;
  end if;
  update produtos p set estoque = p.estoque + i.quantidade
    from compra_itens i
   where i.compra_id = p_compra and i.produto_id = p.id;
  delete from compras where id = p_compra;
end;
$$;

-- A conta de família vê o saldo da família da própria criança, e mais nada.
create or replace function portal_moedas(p_crianca uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    coalesce((
      select sum(e.valor_aplicado)
        from familia_criancas irmao
        join pontuacao_eventos e on e.crianca_id = irmao.crianca_id
       where irmao.familia_id = fc.familia_id), 0)::integer
    - coalesce((select sum(c.total) from compras c where c.familia_id = fc.familia_id), 0)::integer
  from familia_criancas fc
  where fc.crianca_id = p_crianca and portal_pode_ver(p_crianca);
$$;

revoke execute on function registrar_compra(uuid, jsonb), cancelar_compra(uuid), portal_moedas(uuid) from public;
grant execute on function registrar_compra(uuid, jsonb), cancelar_compra(uuid), portal_moedas(uuid) to authenticated;

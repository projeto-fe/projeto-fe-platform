-- ============================================================================
-- Inscrição em atividade pedida pelo portal, aprovada pela coordenação.
--
-- Uma atividade só aparece para a família quando a coordenação abre as
-- inscrições, com vagas e faixa de idade opcionais. Ficam numa tabela à parte
-- para as telas antigas não dependerem desta migração.
-- ============================================================================

set lock_timeout = '10s';
set statement_timeout = '60s';

create table inscricao_aberta (
  atividade_id uuid primary key references areas (id) on delete cascade,
  vagas integer check (vagas > 0),
  idade_min smallint check (idade_min between 0 and 99),
  idade_max smallint check (idade_max between 0 and 99),
  criado_em timestamptz not null default now(),
  constraint faixa_em_ordem check (idade_min <= idade_max)
);

create table pedidos_de_inscricao (
  id uuid primary key default gen_random_uuid(),
  crianca_id uuid not null references criancas (id) on delete cascade,
  atividade_id uuid not null references areas (id) on delete cascade,
  pedido_por uuid references contas_portal (id) on delete set null,
  status situacao_do_pedido not null default 'pendente',
  decidido_por uuid references perfis (id) on delete set null,
  decidido_em timestamptz,
  criado_em timestamptz not null default now()
);

create unique index pedidos_de_inscricao_um_pendente
  on pedidos_de_inscricao (crianca_id, atividade_id) where status = 'pendente';
create index pedidos_de_inscricao_atividade_idx on pedidos_de_inscricao (atividade_id, status);

alter table inscricao_aberta enable row level security;
alter table pedidos_de_inscricao enable row level security;

create policy inscricao_aberta_leitura on inscricao_aberta
  for select to authenticated using (esta_ativo());
create policy inscricao_aberta_coordenacao on inscricao_aberta
  for all to authenticated
  using (e_admin() or tem_papel_na_area(atividade_id, 'coordenador'))
  with check (
    (e_admin() or tem_papel_na_area(atividade_id, 'coordenador'))
    and exists (select 1 from areas a where a.id = atividade_id and a.tipo = 'atividade')
  );

-- Pedir e decidir passam só pelas funções abaixo.
create policy pedidos_de_inscricao_coordenacao on pedidos_de_inscricao
  for select to authenticated
  using (e_admin() or tem_papel_na_area(atividade_id, 'coordenador'));

grant select, insert, update, delete on inscricao_aberta to authenticated;
grant select on pedidos_de_inscricao to authenticated;

-- O que a família e o adolescente enxergam: as atividades abertas para a idade.
create or replace function portal_inscricoes(p_crianca uuid)
returns table (
  atividade_id uuid,
  atividade_nome text,
  area_nome text,
  situacao text,
  vagas_livres integer,
  horarios jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    a.id,
    a.nome,
    pai.nome,
    case
      when p.status = 'pendente' then 'pendente'
      when o.vagas <= ocupadas.total then 'lotada'
      when p.status = 'recusado' then 'recusada'
      else 'disponivel'
    end,
    greatest(o.vagas - ocupadas.total, 0),
    coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'frequencia', h.frequencia, 'dia_semana', h.dia_semana,
                  'dia_do_mes', h.dia_do_mes, 'semana_do_mes', h.semana_do_mes,
                  'hora_inicio', h.hora_inicio, 'hora_fim', h.hora_fim)
                order by h.dia_semana, h.hora_inicio)
         from atividade_horarios h
        where h.atividade_id = a.id and h.ativo),
      '[]'::jsonb)
  from criancas c
  cross join inscricao_aberta o
  join areas a on a.id = o.atividade_id and a.ativo
  join areas pai on pai.id = a.parent_id and pai.ativo
  cross join lateral (
    select count(*)::integer as total
      from crianca_atividades i
      join criancas m on m.id = i.crianca_id and m.ativo
     where i.atividade_id = a.id
  ) ocupadas
  left join lateral (
    select status from pedidos_de_inscricao p
     where p.crianca_id = c.id and p.atividade_id = a.id
     order by p.criado_em desc limit 1
  ) p on true
  where c.id = p_crianca and c.ativo and portal_pode_ver(c.id)
    and (o.idade_min is null or extract(year from age(c.data_nascimento)) >= o.idade_min)
    and (o.idade_max is null or extract(year from age(c.data_nascimento)) <= o.idade_max)
    and not exists (
      select 1 from crianca_atividades i where i.crianca_id = c.id and i.atividade_id = a.id)
  order by pai.nome, a.nome;
$$;

create or replace function portal_pedir_inscricao(p_crianca uuid, p_atividade uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  estado text;
begin
  select situacao into estado from portal_inscricoes(p_crianca) where atividade_id = p_atividade;

  if estado is null then
    raise exception 'inscricao: atividade indisponível para este cadastro.';
  end if;
  if estado = 'lotada' then
    raise exception 'inscricao: não há mais vagas.';
  end if;
  -- repetir o toque não cria outro pedido
  insert into pedidos_de_inscricao (crianca_id, atividade_id, pedido_por)
  values (p_crianca, p_atividade, auth.uid())
  on conflict (crianca_id, atividade_id) where status = 'pendente' do nothing;
end;
$$;

create or replace function portal_desistir_da_inscricao(p_crianca uuid, p_atividade uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not portal_pode_ver(p_crianca) then
    raise exception 'inscricao: cadastro fora da sua conta.';
  end if;
  delete from pedidos_de_inscricao
   where crianca_id = p_crianca and atividade_id = p_atividade and status = 'pendente';
end;
$$;

create or replace function decidir_inscricao(p_pedido uuid, p_aprovar boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pedido pedidos_de_inscricao;
  limite integer;
begin
  select * into pedido from pedidos_de_inscricao where id = p_pedido for update;

  if pedido.id is null
     or not (e_admin() or tem_papel_na_area(pedido.atividade_id, 'coordenador')) then
    raise exception 'inscricao: apenas a coordenação da área decide.';
  end if;
  if pedido.status <> 'pendente' then
    raise exception 'inscricao: este pedido já foi decidido.';
  end if;

  if p_aprovar then
    -- trava a linha das vagas: duas aprovações ao mesmo tempo não estouram o limite
    select vagas into limite from inscricao_aberta
     where atividade_id = pedido.atividade_id for update;
    if limite <= (select count(*) from crianca_atividades i
                    join criancas c on c.id = i.crianca_id and c.ativo
                   where i.atividade_id = pedido.atividade_id) then
      raise exception 'inscricao: não há mais vagas.';
    end if;
    insert into crianca_atividades (crianca_id, atividade_id)
    values (pedido.crianca_id, pedido.atividade_id)
    on conflict do nothing;
  end if;

  update pedidos_de_inscricao
     set status = case when p_aprovar then 'aprovado' else 'recusado' end::situacao_do_pedido,
         decidido_por = auth.uid(), decidido_em = now()
   where id = p_pedido;
end;
$$;

revoke execute on function
  portal_inscricoes(uuid), portal_pedir_inscricao(uuid, uuid),
  portal_desistir_da_inscricao(uuid, uuid), decidir_inscricao(uuid, boolean)
  from public;
grant execute on function
  portal_inscricoes(uuid), portal_pedir_inscricao(uuid, uuid),
  portal_desistir_da_inscricao(uuid, uuid), decidir_inscricao(uuid, boolean)
  to authenticated;

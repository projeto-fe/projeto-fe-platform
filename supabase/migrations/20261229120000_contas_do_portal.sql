-- ============================================================================
-- Contas de família e de adolescente.
--
-- Quem é de fora da equipe NÃO ganha linha em `perfis`. Todas as políticas
-- anteriores perguntam por `perfis` ou `area_membros`, então uma conta do
-- portal nasce sem enxergar tabela nenhuma. O que ela vê sai só das funções
-- `portal_*`, com as colunas escolhidas uma a uma.
--
-- Regra de entrada: o responsável autoriza e a coordenação aprova. O banco
-- recusa um pedido aprovado sem a autorização registrada.
-- ============================================================================

set lock_timeout = '10s';
set statement_timeout = '60s';

-- ----------------------------------------------------------------------------
-- O gatilho de perfil passa a ignorar contas do portal.
--
-- A marca vem de raw_user_meta_data porque é o que existe no momento do
-- insert. Ela só retira acesso: quem a informa deixa de ganhar perfil.
-- ----------------------------------------------------------------------------
create or replace function criar_perfil_para_novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  primeiro boolean;
  nome_informado text;
begin
  if new.raw_user_meta_data ->> 'conta' = 'portal' then
    return new;
  end if;

  select not exists (select 1 from perfis) into primeiro;

  nome_informado := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(new.email, '@', 1)
  );

  insert into perfis (id, nome, email, is_admin, ativo)
  values (new.id, nome_informado, new.email, primeiro, true)
  on conflict (id) do nothing;

  if primeiro then
    insert into auditoria (ator_id, acao, entidade, entidade_id, detalhe, sensivel)
    values (
      new.id,
      'bootstrap do primeiro administrador',
      'perfis',
      new.id::text,
      jsonb_build_object('email', new.email),
      true
    );
  end if;

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Tabelas
-- ----------------------------------------------------------------------------
create type tipo_de_conta_do_portal as enum ('responsavel', 'adolescente');
create type situacao_do_pedido as enum ('pendente', 'aprovado', 'recusado');

create table contas_portal (
  id uuid primary key references auth.users (id) on delete cascade,
  tipo tipo_de_conta_do_portal not null,
  nome text not null,
  email text not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table conta_criancas (
  conta_id uuid not null references contas_portal (id) on delete cascade,
  crianca_id uuid not null references criancas (id) on delete cascade,
  primary key (conta_id, crianca_id)
);

create index conta_criancas_crianca_idx on conta_criancas (crianca_id);

create table pedidos_de_cadastro (
  id uuid primary key default gen_random_uuid(),
  nome_completo text not null check (length(nome_completo) between 3 and 120),
  data_nascimento date not null,
  email text not null check (length(email) <= 254),
  responsavel_nome text not null check (length(responsavel_nome) between 3 and 120),
  responsavel_telefone text not null check (length(responsavel_telefone) between 8 and 20),
  -- hash do endereço de origem, só para limitar abuso do formulário público
  origem_hash text,
  status situacao_do_pedido not null default 'pendente',
  autorizacao_responsavel_nome text,
  autorizacao_data date,
  autorizacao_arquivo text,
  crianca_id uuid references criancas (id) on delete set null,
  decidido_por uuid references perfis (id) on delete set null,
  decidido_em timestamptz,
  criado_em timestamptz not null default now(),
  constraint aprovado_tem_autorizacao check (
    status <> 'aprovado'
    or (autorizacao_responsavel_nome is not null
        and autorizacao_data is not null
        and autorizacao_arquivo is not null)
  )
);

create unique index pedidos_um_pendente_por_pessoa
  on pedidos_de_cadastro (lower(email), lower(nome_completo))
  where status = 'pendente';

create index pedidos_status_idx on pedidos_de_cadastro (status, criado_em);
create index pedidos_origem_idx on pedidos_de_cadastro (origem_hash, criado_em);

create table convites_portal (
  id uuid primary key default gen_random_uuid(),
  tipo tipo_de_conta_do_portal not null,
  email text not null,
  nome text not null,
  token_hash text not null unique,
  expira_em timestamptz not null,
  aceito_em timestamptz,
  criado_por uuid references perfis (id) on delete set null,
  criado_em timestamptz not null default now()
);

create table convite_portal_criancas (
  convite_id uuid not null references convites_portal (id) on delete cascade,
  crianca_id uuid not null references criancas (id) on delete cascade,
  primary key (convite_id, crianca_id)
);

comment on column convites_portal.token_hash is
  'Hash do token. O valor em claro só existe no e-mail enviado.';

-- Redefinição de senha passa a valer para qualquer conta do autenticador.
alter table redefinicoes_senha drop constraint redefinicoes_senha_usuario_id_fkey;
alter table redefinicoes_senha
  add constraint redefinicoes_senha_usuario_id_fkey
  foreign key (usuario_id) references auth.users (id) on delete cascade;

-- ----------------------------------------------------------------------------
-- Guardas
-- ----------------------------------------------------------------------------

-- Se alguém criar a conta sem a marca, ela ganharia perfil de equipe. Aqui a
-- criação falha alto em vez de passar despercebida.
create or replace function recusar_conta_da_equipe()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from perfis where id = new.id) then
    raise exception 'Conta da equipe não pode ser conta do portal.';
  end if;
  return new;
end;
$$;

create trigger contas_portal_fora_da_equipe
  before insert or update of id on contas_portal
  for each row execute function recusar_conta_da_equipe();

create or replace function limitar_vinculo_do_adolescente()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from contas_portal where id = new.conta_id and tipo = 'adolescente')
     and exists (select 1 from conta_criancas where conta_id = new.conta_id) then
    raise exception 'Conta de adolescente vale para um cadastro só.';
  end if;
  return new;
end;
$$;

create trigger conta_criancas_um_por_adolescente
  before insert on conta_criancas
  for each row execute function limitar_vinculo_do_adolescente();

revoke execute on function recusar_conta_da_equipe(), limitar_vinculo_do_adolescente() from public;

-- Quem decide sobre cadastro e acesso: administração e coordenação.
create or replace function e_da_gestao()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e_admin() or e_coordenador_de_alguma_area();
$$;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
alter table contas_portal           enable row level security;
alter table conta_criancas          enable row level security;
alter table pedidos_de_cadastro     enable row level security;
alter table convites_portal         enable row level security;
alter table convite_portal_criancas enable row level security;

create policy contas_portal_propria on contas_portal
  for select to authenticated
  using (id = auth.uid());

create policy contas_portal_gestao_le on contas_portal
  for select to authenticated
  using (e_da_gestao());

create policy contas_portal_gestao_atualiza on contas_portal
  for update to authenticated
  using (e_da_gestao())
  with check (e_da_gestao());

create policy conta_criancas_propria on conta_criancas
  for select to authenticated
  using (conta_id = auth.uid());

create policy conta_criancas_gestao on conta_criancas
  for all to authenticated
  using (e_da_gestao())
  with check (e_da_gestao());

-- Aprovar não é UPDATE direto: passa pela função, que confere tudo.
create policy pedidos_gestao_le on pedidos_de_cadastro
  for select to authenticated
  using (e_da_gestao());

create policy convites_portal_gestao on convites_portal
  for all to authenticated
  using (e_da_gestao())
  with check (e_da_gestao());

create policy convite_portal_criancas_gestao on convite_portal_criancas
  for all to authenticated
  using (e_da_gestao())
  with check (e_da_gestao());

-- ----------------------------------------------------------------------------
-- Decisão do pedido
-- ----------------------------------------------------------------------------
create or replace function aprovar_pedido_de_cadastro(
  p_pedido uuid,
  p_responsavel_nome text,
  p_data date,
  p_arquivo text,
  p_crianca uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pedido pedidos_de_cadastro;
  alvo uuid := p_crianca;
begin
  if not e_da_gestao() then
    raise exception 'Apenas coordenação ou administração aprova cadastro.';
  end if;

  if coalesce(trim(p_responsavel_nome), '') = '' or p_data is null
     or coalesce(trim(p_arquivo), '') = '' then
    raise exception 'A autorização do responsável é obrigatória.';
  end if;

  if p_data > current_date then
    raise exception 'A data da autorização não pode ser futura.';
  end if;

  -- trava a linha: dois cliques não criam dois cadastros
  select * into pedido from pedidos_de_cadastro where id = p_pedido for update;

  if pedido.id is null or pedido.status <> 'pendente' then
    raise exception 'Pedido inexistente ou já decidido.';
  end if;

  if alvo is null then
    insert into criancas (nome_completo, data_nascimento, criado_por)
    values (pedido.nome_completo, pedido.data_nascimento, auth.uid())
    returning id into alvo;
  end if;

  insert into criancas_dados_sensiveis (
    crianca_id, telefone_principal,
    autorizacao_responsavel_nome, autorizacao_data, autorizacao_colhida_por
  )
  values (alvo, pedido.responsavel_telefone, trim(p_responsavel_nome), p_data, auth.uid())
  on conflict (crianca_id) do update set
    autorizacao_responsavel_nome = excluded.autorizacao_responsavel_nome,
    autorizacao_data = excluded.autorizacao_data,
    autorizacao_colhida_por = excluded.autorizacao_colhida_por,
    atualizado_em = now();

  update pedidos_de_cadastro set
    status = 'aprovado',
    autorizacao_responsavel_nome = trim(p_responsavel_nome),
    autorizacao_data = p_data,
    autorizacao_arquivo = p_arquivo,
    crianca_id = alvo,
    decidido_por = auth.uid(),
    decidido_em = now()
  where id = p_pedido;

  return alvo;
end;
$$;

create or replace function recusar_pedido_de_cadastro(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not e_da_gestao() then
    raise exception 'Apenas coordenação ou administração recusa cadastro.';
  end if;

  update pedidos_de_cadastro
     set status = 'recusado', decidido_por = auth.uid(), decidido_em = now()
   where id = p_pedido and status = 'pendente';

  if not found then
    raise exception 'Pedido inexistente ou já decidido.';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- O que a família e o adolescente enxergam
-- ----------------------------------------------------------------------------
create or replace function portal_pode_ver(p_crianca uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from conta_criancas v
      join contas_portal c on c.id = v.conta_id
     where c.id = auth.uid() and c.ativo and v.crianca_id = p_crianca
  );
$$;

create or replace function portal_minhas_criancas()
returns table (
  crianca_id uuid,
  nome_completo text,
  matricula integer,
  data_nascimento date,
  pontos integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    c.id, c.nome_completo, c.matricula, c.data_nascimento,
    coalesce((select sum(e.valor_aplicado) from pontuacao_eventos e where e.crianca_id = c.id), 0)::integer
  from criancas c
  where c.ativo and portal_pode_ver(c.id)
  order by c.nome_completo;
$$;

-- Sem quem lançou e sem observação: são anotações da equipe.
create or replace function portal_extrato(p_crianca uuid)
returns table (criado_em timestamptz, rotulo text, valor integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.lancado_em, m.rotulo, e.valor_aplicado
    from pontuacao_eventos e
    left join motivos_pontuacao m on m.id = e.motivo_id
   where e.crianca_id = p_crianca and portal_pode_ver(p_crianca)
   order by e.lancado_em desc
   limit 50;
$$;

-- Uma linha por horário; atividade sem horário vem com os campos vazios.
create or replace function portal_atividades(p_crianca uuid)
returns table (
  atividade_id uuid,
  atividade_nome text,
  horario_id uuid,
  frequencia frequencia_de_horario,
  dia_semana smallint,
  dia_do_mes smallint,
  semana_do_mes smallint,
  hora_inicio time,
  hora_fim time,
  local text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    a.id, a.nome, h.id, h.frequencia, h.dia_semana, h.dia_do_mes,
    h.semana_do_mes, h.hora_inicio, h.hora_fim, h.local
  from crianca_atividades i
  join areas a on a.id = i.atividade_id and a.ativo
  left join atividade_horarios h on h.atividade_id = a.id and h.ativo
  where i.crianca_id = p_crianca and portal_pode_ver(p_crianca)
  order by a.nome, h.dia_semana, h.hora_inicio;
$$;

revoke execute on function
  e_da_gestao(),
  aprovar_pedido_de_cadastro(uuid, text, date, text, uuid),
  recusar_pedido_de_cadastro(uuid),
  portal_pode_ver(uuid), portal_minhas_criancas(),
  portal_extrato(uuid), portal_atividades(uuid)
  from public;

grant execute on function
  e_da_gestao(),
  aprovar_pedido_de_cadastro(uuid, text, date, text, uuid),
  recusar_pedido_de_cadastro(uuid),
  portal_minhas_criancas(), portal_extrato(uuid), portal_atividades(uuid)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Concessões explícitas
-- ----------------------------------------------------------------------------
grant select, update                 on contas_portal           to authenticated;
grant select, insert, delete         on conta_criancas          to authenticated;
grant select                         on pedidos_de_cadastro     to authenticated;
grant select, insert, delete         on convites_portal         to authenticated;
grant select, insert, delete         on convite_portal_criancas to authenticated;

-- Formulário público e aceite de convite: quem os usa ainda não tem sessão.
grant select, insert on pedidos_de_cadastro     to service_role;
grant select, update on convites_portal         to service_role;
grant select         on convite_portal_criancas to service_role;
grant select, insert on contas_portal           to service_role;
grant select, insert on conta_criancas          to service_role;

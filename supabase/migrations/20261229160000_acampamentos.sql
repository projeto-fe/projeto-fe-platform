-- ============================================================================
-- Acampamentos, com inscrição e autorização por criança (spec 0006, fase 3)
--
-- Toda a equipe vê o acampamento, quem vai e a situação de cada autorização.
-- Quem inscreve e quem registra autorização é a coordenação. Os itens de
-- conferência, qualquer pessoa ativa da equipe marca: é quem está na porta do
-- ônibus.
--
-- A autorização segue a regra do uso de imagem: uma linha por acontecimento em
-- documentos_crianca, vale a mais recente.
-- ============================================================================

create table acampamentos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  local text check (length(local) <= 160),
  inicio date not null,
  fim date not null,
  vagas integer check (vagas > 0),
  -- em centavos, por criança; informativo
  custo bigint check (custo >= 0),
  observacao text check (length(observacao) <= 1000),
  criado_em timestamptz not null default now(),
  constraint fim_depois_do_inicio check (fim >= inicio)
);

create table acampamento_participantes (
  acampamento_id uuid not null references acampamentos (id) on delete restrict,
  crianca_id uuid not null references criancas (id) on delete cascade,
  incluido_em timestamptz not null default now(),
  primary key (acampamento_id, crianca_id)
);

create table acampamento_itens (
  id uuid primary key default gen_random_uuid(),
  acampamento_id uuid not null references acampamentos (id) on delete cascade,
  rotulo text not null check (length(trim(rotulo)) between 1 and 80),
  criado_em timestamptz not null default now(),
  unique (acampamento_id, rotulo)
);

create table acampamento_marcas (
  item_id uuid not null references acampamento_itens (id) on delete cascade,
  crianca_id uuid not null references criancas (id) on delete cascade,
  marcado_por uuid default auth.uid() references perfis (id) on delete set null,
  marcado_em timestamptz not null default now(),
  primary key (item_id, crianca_id)
);

-- A trava na linha do acampamento faz duas inscrições simultâneas não
-- passarem juntas da última vaga.
create or replace function conferir_vagas()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  limite integer;
begin
  select vagas into limite from acampamentos where id = new.acampamento_id for update;
  if limite is not null and (
    select count(*) from acampamento_participantes where acampamento_id = new.acampamento_id
  ) >= limite then
    raise exception 'Não há mais vagas neste acampamento.';
  end if;
  return new;
end;
$$;

create trigger acampamento_participantes_vagas
  before insert on acampamento_participantes
  for each row execute function conferir_vagas();

alter type tipo_de_documento add value 'saida_acampamento';

alter table documentos_crianca
  add column acampamento_id uuid references acampamentos (id) on delete restrict,
  add constraint acampamento_so_na_saida
    check ((tipo = 'uso_de_imagem') = (acampamento_id is null));

create index documentos_crianca_acampamento_idx
  on documentos_crianca (acampamento_id, crianca_id, registrado_em desc)
  where acampamento_id is not null;

alter table acampamentos enable row level security;
alter table acampamento_participantes enable row level security;
alter table acampamento_itens enable row level security;
alter table acampamento_marcas enable row level security;

create policy acampamentos_equipe_le on acampamentos
  for select to authenticated using (esta_ativo());
create policy acampamentos_gestao_cria on acampamentos
  for insert to authenticated with check (e_da_gestao());
create policy acampamentos_gestao_altera on acampamentos
  for update to authenticated using (e_da_gestao()) with check (e_da_gestao());

create policy participantes_equipe_le on acampamento_participantes
  for select to authenticated using (esta_ativo());
create policy participantes_gestao_inclui on acampamento_participantes
  for insert to authenticated with check (e_da_gestao());
create policy participantes_gestao_retira on acampamento_participantes
  for delete to authenticated using (e_da_gestao());

create policy itens_equipe_le on acampamento_itens
  for select to authenticated using (esta_ativo());
create policy itens_gestao_cria on acampamento_itens
  for insert to authenticated with check (e_da_gestao());
create policy itens_gestao_apaga on acampamento_itens
  for delete to authenticated using (e_da_gestao());

create policy marcas_equipe_le on acampamento_marcas
  for select to authenticated using (esta_ativo());
create policy marcas_equipe_marca on acampamento_marcas
  for insert to authenticated with check (esta_ativo() and marcado_por = auth.uid());
create policy marcas_equipe_desmarca on acampamento_marcas
  for delete to authenticated using (esta_ativo());

grant select, insert, update on acampamentos to authenticated;
grant select, insert, delete on acampamento_participantes, acampamento_itens, acampamento_marcas
  to authenticated;

-- A situação, sem quem assinou nem o arquivo.
create or replace function situacoes_de_acampamento(p_acampamento uuid)
returns table (crianca_id uuid, situacao text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct on (d.crianca_id) d.crianca_id, d.situacao::text
    from documentos_crianca d
   where d.acampamento_id = p_acampamento and esta_ativo()
   order by d.crianca_id, d.registrado_em desc;
$$;

revoke execute on function conferir_vagas() from public;
revoke execute on function situacoes_de_acampamento(uuid) from public;
grant execute on function situacoes_de_acampamento(uuid) to authenticated;

-- ============================================================================
-- Autorização de uso de imagem, por criança (spec 0006, fase 2)
--
-- Cada linha é um acontecimento (enviada, autorizada, recusada, revogada) e
-- vale a mais recente. Nada é reescrito: a revogação fica ao lado da
-- autorização que ela desfaz.
--
-- Quem assinou e o arquivo são dado da coordenação. A situação, sozinha, toda
-- a equipe precisa saber antes de fotografar: ela sai pela função
-- situacoes_de_imagem().
-- ============================================================================

create type tipo_de_documento as enum ('uso_de_imagem');
create type situacao_de_documento as enum ('enviada', 'autorizada', 'recusada', 'revogada');

create table documentos_crianca (
  id uuid primary key default gen_random_uuid(),
  crianca_id uuid not null references criancas (id) on delete cascade,
  tipo tipo_de_documento not null default 'uso_de_imagem',
  situacao situacao_de_documento not null,
  responsavel_nome text,
  data date not null,
  valida_ate date,
  arquivo text,
  observacao text check (length(observacao) <= 500),
  registrado_por uuid references perfis (id) on delete set null,
  registrado_em timestamptz not null default now(),
  constraint autorizada_tem_termo check (
    situacao <> 'autorizada'
    or (coalesce(trim(responsavel_nome), '') <> '' and arquivo is not null)
  ),
  constraint decisao_tem_quem_decidiu check (
    situacao = 'enviada' or coalesce(trim(responsavel_nome), '') <> ''
  ),
  constraint validade_depois_da_data check (valida_ate is null or valida_ate >= data)
);

create index documentos_crianca_vigente_idx
  on documentos_crianca (crianca_id, tipo, registrado_em desc);

-- quem registrou e quando não vêm do cliente
create or replace function carimbar_documento()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data não pode ser futura.';
  end if;
  new.registrado_por := auth.uid();
  new.registrado_em := clock_timestamp();
  return new;
end;
$$;

create trigger documentos_crianca_carimbo
  before insert on documentos_crianca
  for each row execute function carimbar_documento();

alter table documentos_crianca enable row level security;

create policy documentos_gestao_le on documentos_crianca
  for select to authenticated using (e_da_gestao());
create policy documentos_gestao_registra on documentos_crianca
  for insert to authenticated with check (e_da_gestao());

grant select, insert on documentos_crianca to authenticated;

create or replace function situacoes_de_imagem()
returns table (crianca_id uuid, situacao text, data date, valida_ate date)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct on (d.crianca_id)
         d.crianca_id,
         case
           when d.situacao = 'autorizada'
                and d.valida_ate < (now() at time zone 'America/Sao_Paulo')::date
             then 'vencida'
           else d.situacao::text
         end,
         d.data,
         d.valida_ate
    from documentos_crianca d
   where d.tipo = 'uso_de_imagem' and esta_ativo()
   order by d.crianca_id, d.registrado_em desc;
$$;

create or replace function portal_uso_de_imagem(p_crianca uuid)
returns table (situacao text, data date, valida_ate date)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
           when d.situacao = 'autorizada'
                and d.valida_ate < (now() at time zone 'America/Sao_Paulo')::date
             then 'vencida'
           else d.situacao::text
         end,
         d.data,
         d.valida_ate
    from documentos_crianca d
   where d.crianca_id = p_crianca and d.tipo = 'uso_de_imagem' and portal_pode_ver(p_crianca)
   order by d.registrado_em desc
   limit 1;
$$;

revoke execute on function carimbar_documento() from public;
revoke execute on function situacoes_de_imagem(), portal_uso_de_imagem(uuid) from public;
grant execute on function situacoes_de_imagem(), portal_uso_de_imagem(uuid) to authenticated;

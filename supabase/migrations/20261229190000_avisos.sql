-- ============================================================================
-- Avisos (spec 0006, fase 8): caixa de avisos com público escolhido e leitura
-- por pessoa. Sem notificação no celular por enquanto.
-- ============================================================================

create type publico_do_aviso as enum ('todos', 'equipe', 'familias', 'adolescentes');

create table avisos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(trim(titulo)) between 1 and 120),
  texto text not null check (length(trim(texto)) between 1 and 2000),
  publico publico_do_aviso not null,
  criado_por uuid default auth.uid() references perfis (id) on delete set null,
  criado_em timestamptz not null default now()
);

-- conta_id é de pessoa da equipe ou de conta do portal
create table avisos_lidos (
  aviso_id uuid not null references avisos (id) on delete cascade,
  conta_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lido_em timestamptz not null default now(),
  primary key (aviso_id, conta_id)
);

alter table avisos enable row level security;
alter table avisos_lidos enable row level security;

create policy avisos_leitura on avisos
  for select to authenticated
  using (e_da_gestao() or (esta_ativo() and publico in ('todos', 'equipe')));
create policy avisos_escrita on avisos
  for insert to authenticated with check (e_da_gestao());
create policy avisos_exclusao on avisos
  for delete to authenticated using (e_da_gestao());

create policy lidos_leitura on avisos_lidos
  for select to authenticated using (conta_id = auth.uid() or e_da_gestao());
-- o exists passa pela política de avisos: só se marca o que se enxerga
create policy lidos_insercao on avisos_lidos
  for insert to authenticated
  with check (conta_id = auth.uid() and exists (select 1 from avisos a where a.id = aviso_id));

grant select, insert, delete on avisos to authenticated;
grant select, insert on avisos_lidos to authenticated;

-- o número no sino da equipe; aviso só para famílias não conta para ela
create or replace function avisos_nao_lidos()
returns integer
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select count(*)::integer
    from avisos a
   where a.publico in ('todos', 'equipe')
     and a.criado_por is distinct from auth.uid()
     and not exists (select 1 from avisos_lidos l where l.aviso_id = a.id and l.conta_id = auth.uid());
$$;

create or replace function portal_avisos()
returns table (aviso_id uuid, titulo text, texto text, criado_em timestamptz, lido boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.id, a.titulo, a.texto, a.criado_em,
         exists (select 1 from avisos_lidos l where l.aviso_id = a.id and l.conta_id = c.id)
    from contas_portal c
    join avisos a
      on a.publico = 'todos'
      or (a.publico = 'familias' and c.tipo = 'responsavel')
      or (a.publico = 'adolescentes' and c.tipo = 'adolescente')
   where c.id = auth.uid() and c.ativo
   order by a.criado_em desc
   limit 30;
$$;

create or replace function portal_ler_aviso(p_aviso uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into avisos_lidos (aviso_id, conta_id)
  select aviso_id, auth.uid() from portal_avisos() where aviso_id = p_aviso
  on conflict do nothing;
$$;

revoke execute on function avisos_nao_lidos(), portal_avisos(), portal_ler_aviso(uuid) from public;
grant execute on function avisos_nao_lidos(), portal_avisos(), portal_ler_aviso(uuid) to authenticated;

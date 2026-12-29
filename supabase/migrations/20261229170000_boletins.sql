-- ============================================================================
-- Notas da escola, por bimestre (spec 0006, fase 4)
--
-- Um boletim por criança, ano e bimestre, com as notas e a foto do papel.
-- Nota é dado da criança: só a coordenação e a administração leem e escrevem.
-- A nota vai em décimos inteiros (7,5 = 75).
-- ============================================================================

create table boletins (
  id uuid primary key default gen_random_uuid(),
  crianca_id uuid not null references criancas (id) on delete cascade,
  ano smallint not null check (ano between 2000 and 2100),
  bimestre smallint not null check (bimestre between 1 and 4),
  arquivo text,
  observacao text check (length(observacao) <= 500),
  registrado_por uuid default auth.uid() references perfis (id) on delete set null,
  registrado_em timestamptz not null default now(),
  unique (crianca_id, ano, bimestre)
);

create table notas_escolares (
  boletim_id uuid not null references boletins (id) on delete cascade,
  materia text not null check (length(trim(materia)) between 1 and 60),
  nota smallint not null check (nota between 0 and 100),
  primary key (boletim_id, materia)
);

alter table boletins enable row level security;
alter table notas_escolares enable row level security;

create policy boletins_gestao on boletins
  for all to authenticated using (e_da_gestao()) with check (e_da_gestao());
create policy notas_gestao on notas_escolares
  for all to authenticated using (e_da_gestao()) with check (e_da_gestao());

grant select, insert, update, delete on boletins, notas_escolares to authenticated;

-- Boletim e notas entram juntos ou não entram. Sem foto nova, fica a anterior.
create or replace function salvar_boletim(
  p_crianca uuid,
  p_ano integer,
  p_bimestre integer,
  p_notas jsonb,
  p_arquivo text default null,
  p_observacao text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  alvo uuid;
begin
  insert into boletins (crianca_id, ano, bimestre, arquivo, observacao)
  values (p_crianca, p_ano, p_bimestre, p_arquivo, p_observacao)
  on conflict (crianca_id, ano, bimestre) do update
    set arquivo = coalesce(excluded.arquivo, boletins.arquivo),
        observacao = excluded.observacao,
        registrado_por = auth.uid(),
        registrado_em = now()
  returning id into alvo;

  delete from notas_escolares where boletim_id = alvo;
  insert into notas_escolares (boletim_id, materia, nota)
  select alvo, trim(n ->> 'materia'), (n ->> 'nota')::smallint
    from jsonb_array_elements(p_notas) n;

  return alvo;
end;
$$;

revoke execute on function salvar_boletim(uuid, integer, integer, jsonb, text, text) from public;
grant execute on function salvar_boletim(uuid, integer, integer, jsonb, text, text) to authenticated;

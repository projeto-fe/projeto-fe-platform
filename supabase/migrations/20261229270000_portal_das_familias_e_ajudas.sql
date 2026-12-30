-- ============================================================================
-- Portal das famílias: envio da autorização de imagem, notas e acampamentos.
-- Moedas Fé por ajuda da família no projeto (spec 0006).
--
-- O envio da família não vale como autorização: fica pendente até a
-- coordenação conferir o papel. Só a aprovação grava em documentos_crianca.
-- ============================================================================

set lock_timeout = '10s';
set statement_timeout = '60s';

create table envios_de_autorizacao (
  id uuid primary key,
  crianca_id uuid not null references criancas (id) on delete cascade,
  conta_id uuid references contas_portal (id) on delete set null,
  responsavel_nome text not null check (length(trim(responsavel_nome)) between 3 and 120),
  -- o caminho sai do id: quem chama não escolhe para qual arquivo apontar
  arquivo text generated always as ('imagem/' || id::text) stored,
  status situacao_do_pedido not null default 'pendente',
  motivo text check (length(motivo) <= 300),
  enviado_em timestamptz not null default now(),
  decidido_por uuid references perfis (id) on delete set null,
  decidido_em timestamptz
);

create unique index envios_um_pendente_por_crianca
  on envios_de_autorizacao (crianca_id) where status = 'pendente';

alter table envios_de_autorizacao enable row level security;
create policy envios_gestao_le on envios_de_autorizacao
  for select to authenticated using (e_da_gestao());
grant select on envios_de_autorizacao to authenticated;

-- Só responsável ativo da criança. Adolescente não autoriza o próprio uso de imagem.
create or replace function portal_e_responsavel(p_crianca uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select portal_pode_ver(p_crianca)
     and exists (select 1 from contas_portal c where c.id = auth.uid() and c.tipo = 'responsavel');
$$;

-- Uma linha para o responsável da criança; nenhuma para o resto.
create or replace function portal_envio_de_autorizacao(p_crianca uuid)
returns table (status text, motivo text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.status::text, u.motivo
    from (select 1) um
    left join lateral (
      select e.status, e.motivo
        from envios_de_autorizacao e
       where e.crianca_id = p_crianca
       order by e.enviado_em desc
       limit 1
    ) u on true
   where portal_e_responsavel(p_crianca);
$$;

create or replace function portal_enviar_autorizacao(p_id uuid, p_crianca uuid, p_nome text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not portal_e_responsavel(p_crianca) then
    raise exception 'Só o responsável envia a autorização.' using errcode = '42501';
  end if;
  if exists (select 1 from documentos_crianca d where d.arquivo = 'imagem/' || p_id::text) then
    raise exception 'Envio inválido.' using errcode = '42501';
  end if;
  insert into envios_de_autorizacao (id, crianca_id, conta_id, responsavel_nome)
  values (p_id, p_crianca, auth.uid(), trim(p_nome));
end;
$$;

create or replace function decidir_envio_de_autorizacao(
  p_envio uuid,
  p_aprovar boolean,
  p_motivo text default null,
  p_valida_ate date default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  envio envios_de_autorizacao%rowtype;
begin
  if not e_da_gestao() then
    raise exception 'Só a coordenação confere autorização.' using errcode = '42501';
  end if;

  -- trava a linha: dois cliques não gravam duas autorizações
  select * into envio from envios_de_autorizacao where id = p_envio for update;
  if envio.id is null or envio.status <> 'pendente' then
    raise exception 'Envio inexistente ou já conferido.';
  end if;

  if p_aprovar then
    insert into documentos_crianca (crianca_id, situacao, responsavel_nome, data, valida_ate, arquivo)
    values (
      envio.crianca_id, 'autorizada', envio.responsavel_nome,
      (envio.enviado_em at time zone 'America/Sao_Paulo')::date, p_valida_ate, envio.arquivo
    );
  end if;

  update envios_de_autorizacao set
    status = case when p_aprovar then 'aprovado'::situacao_do_pedido else 'recusado' end,
    motivo = case when p_aprovar then null else nullif(trim(p_motivo), '') end,
    decidido_por = auth.uid(),
    decidido_em = now()
  where id = p_envio;

  return envio.crianca_id;
end;
$$;

-- Só as notas: a observação do boletim é anotação da equipe.
create or replace function portal_boletins(p_crianca uuid)
returns table (ano smallint, bimestre smallint, materia text, nota smallint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select b.ano, b.bimestre, n.materia, n.nota
    from boletins b
    join notas_escolares n on n.boletim_id = b.id
   where b.crianca_id = p_crianca and portal_pode_ver(p_crianca)
   order by b.ano desc, b.bimestre desc, n.materia;
$$;

-- Os acampamentos em que a criança está, sem custo nem observação.
create or replace function portal_acampamentos(p_crianca uuid)
returns table (acampamento_id uuid, nome text, local text, inicio date, fim date, autorizacao text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.id, a.nome, a.local, a.inicio, a.fim,
         (select d.situacao::text
            from documentos_crianca d
           where d.acampamento_id = a.id and d.crianca_id = p_crianca
           order by d.registrado_em desc
           limit 1)
    from acampamento_participantes p
    join acampamentos a on a.id = p.acampamento_id
   where p.crianca_id = p_crianca and portal_pode_ver(p_crianca)
   order by a.inicio desc
   limit 10;
$$;

-- ----------------------------------------------------------------------------
-- Moedas por ajuda da família
-- ----------------------------------------------------------------------------
create table familia_ajudas (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias (id) on delete cascade,
  descricao text not null check (length(trim(descricao)) between 1 and 160),
  data date not null,
  moedas integer not null check (moedas between 1 and 10000),
  registrado_por uuid default auth.uid() references perfis (id) on delete set null,
  registrado_em timestamptz not null default now()
);

create index familia_ajudas_familia_idx on familia_ajudas (familia_id);

alter table familia_ajudas enable row level security;
create policy ajudas_gestao_le on familia_ajudas
  for select to authenticated using (e_da_gestao());
create policy ajudas_gestao_registra on familia_ajudas
  for insert to authenticated with check (e_da_gestao() and registrado_por = auth.uid());
create policy ajudas_gestao_apaga on familia_ajudas
  for delete to authenticated using (e_da_gestao());
grant select, insert, delete on familia_ajudas to authenticated;

create or replace view saldos_das_familias with (security_invoker = true) as
  select
    f.id as familia_id,
    coalesce((
      select sum(e.valor_aplicado)
        from familia_criancas fc
        join pontuacao_eventos e on e.crianca_id = fc.crianca_id
       where fc.familia_id = f.id), 0)::integer
    + coalesce((select sum(a.moedas) from familia_ajudas a where a.familia_id = f.id), 0)::integer
    - coalesce((select sum(c.total) from compras c where c.familia_id = f.id), 0)::integer as saldo
  from familias f;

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
    + coalesce((select sum(a.moedas) from familia_ajudas a where a.familia_id = fc.familia_id), 0)::integer
    - coalesce((select sum(c.total) from compras c where c.familia_id = fc.familia_id), 0)::integer
  from familia_criancas fc
  where fc.crianca_id = p_crianca and portal_pode_ver(p_crianca);
$$;

-- ----------------------------------------------------------------------------
-- Notificações (só o servidor chama)
-- ----------------------------------------------------------------------------
create or replace function push_destinos_do_envio(p_crianca uuid)
returns table (endpoint text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.endpoint
    from push_assinaturas s
    join perfis p on p.id = s.conta_id and p.ativo
   where exists (select 1 from envios_de_autorizacao e where e.crianca_id = p_crianca and e.status = 'pendente')
     and (p.is_admin or exists (
       select 1 from area_membros m where m.usuario_id = p.id and m.papel = 'coordenador'));
$$;

create or replace function push_destinos_da_autorizacao(p_envio uuid)
returns table (endpoint text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.endpoint
    from envios_de_autorizacao e
    join contas_portal c on c.id = e.conta_id and c.ativo
    join push_assinaturas s on s.conta_id = c.id
   where e.id = p_envio and e.status <> 'pendente';
$$;

revoke execute on function
  portal_e_responsavel(uuid), portal_envio_de_autorizacao(uuid),
  portal_enviar_autorizacao(uuid, uuid, text), decidir_envio_de_autorizacao(uuid, boolean, text, date),
  portal_boletins(uuid), portal_acampamentos(uuid)
  from public, anon;
grant execute on function
  portal_envio_de_autorizacao(uuid), portal_enviar_autorizacao(uuid, uuid, text),
  decidir_envio_de_autorizacao(uuid, boolean, text, date),
  portal_boletins(uuid), portal_acampamentos(uuid)
  to authenticated;

revoke execute on function push_destinos_do_envio(uuid), push_destinos_da_autorizacao(uuid)
  from public, anon, authenticated;
grant execute on function push_destinos_do_envio(uuid), push_destinos_da_autorizacao(uuid)
  to service_role;

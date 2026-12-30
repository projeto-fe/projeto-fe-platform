-- ============================================================================
-- Notificação no aparelho (spec 0006, fase 8).
--
-- Só o endereço que o navegador entrega é guardado. A notificação vai sem
-- conteúdo: nenhum dado passa pelo serviço de push do Google ou da Apple.
-- ============================================================================

set lock_timeout = '10s';
set statement_timeout = '60s';

create table push_assinaturas (
  -- o servidor faz POST neste endereço, então só os serviços conhecidos entram
  endpoint text primary key check (
    length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
  ),
  conta_id uuid not null references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);

create index push_assinaturas_conta_idx on push_assinaturas (conta_id);

alter table push_assinaturas enable row level security;
create policy push_assinaturas_propria on push_assinaturas
  for select to authenticated using (conta_id = auth.uid());
grant select on push_assinaturas to authenticated;
grant select, delete on push_assinaturas to service_role;

-- O aparelho passa a ser de quem está logado nele, mesmo que antes fosse de outra pessoa.
create or replace function push_assinar(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (esta_ativo() or exists (select 1 from contas_portal c where c.id = auth.uid() and c.ativo)) then
    raise exception 'push: conta sem acesso.' using errcode = '42501';
  end if;
  insert into push_assinaturas (endpoint, conta_id) values (p_endpoint, auth.uid())
  on conflict (endpoint) do update set conta_id = excluded.conta_id, criado_em = now();
end;
$$;

create or replace function push_desassinar(p_endpoint text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from push_assinaturas where endpoint = p_endpoint and conta_id = auth.uid();
$$;

-- Quem recebe cada coisa. Só o servidor chama: endereço de aparelho não sai
-- para o navegador de outra pessoa.
create or replace function push_destinos_do_aviso(p_aviso uuid)
returns table (endpoint text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.endpoint
    from avisos a
    join push_assinaturas s on s.conta_id is distinct from a.criado_por
   where a.id = p_aviso
     and (
       (a.publico in ('todos', 'equipe')
         and exists (select 1 from perfis p where p.id = s.conta_id and p.ativo))
       or exists (
         select 1 from contas_portal c
          where c.id = s.conta_id and c.ativo
            and (a.publico = 'todos'
              or (a.publico = 'familias' and c.tipo = 'responsavel')
              or (a.publico = 'adolescentes' and c.tipo = 'adolescente')))
     );
$$;

-- pedido de inscrição novo: administração e coordenação da área
create or replace function push_destinos_do_pedido(p_atividade uuid)
returns table (endpoint text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.endpoint
    from push_assinaturas s
    join perfis p on p.id = s.conta_id and p.ativo
   where p.is_admin or exists (
     select 1 from area_membros m
      where m.usuario_id = p.id and m.papel = 'coordenador'
        and m.area_id in (select area_id from areas_ancestrais(p_atividade)));
$$;

-- inscrição decidida: quem acompanha a criança pelo portal
create or replace function push_destinos_da_decisao(p_pedido uuid)
returns table (endpoint text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.endpoint
    from pedidos_de_inscricao d
    join conta_criancas v on v.crianca_id = d.crianca_id
    join contas_portal c on c.id = v.conta_id and c.ativo
    join push_assinaturas s on s.conta_id = c.id
   where d.id = p_pedido and d.status <> 'pendente';
$$;

revoke execute on function push_assinar(text), push_desassinar(text) from public;
grant execute on function push_assinar(text), push_desassinar(text) to authenticated;

revoke execute on function push_destinos_do_aviso(uuid), push_destinos_do_pedido(uuid),
  push_destinos_da_decisao(uuid) from public, anon, authenticated;
grant execute on function push_destinos_do_aviso(uuid), push_destinos_do_pedido(uuid),
  push_destinos_da_decisao(uuid) to service_role;

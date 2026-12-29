-- ============================================================================
-- Papel de área só vale enquanto a conta está ativa.
--
-- Desativar uma pessoa (ADR 0012) precisa bastar no banco, sem depender de a
-- aplicação encerrar a sessão dela. Os dois helpers de área passam a exigir
-- conta ativa, como e_admin() e esta_ativo() já exigiam.
-- ============================================================================

set lock_timeout = '10s';

create or replace function tem_papel_na_area(alvo uuid, papel_minimo papel_na_area)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select esta_ativo() and exists (
    select 1
    from area_membros m
    where m.usuario_id = auth.uid()
      and m.area_id in (select area_id from areas_ancestrais(alvo))
      and (papel_minimo = 'voluntario' or m.papel = 'coordenador')
  );
$$;

create or replace function e_coordenador_de_alguma_area()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select esta_ativo() and exists (
    select 1 from area_membros m
    where m.usuario_id = auth.uid() and m.papel = 'coordenador'
  );
$$;

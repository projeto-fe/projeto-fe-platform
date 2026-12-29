-- ============================================================================
-- A estrutura tem dois níveis: área e, dentro dela, atividade.
--
-- O gatilho só olha quando o lugar ou o tipo do nó muda. O que já estava
-- gravado em outro formato continua legível e editável, e nada é apagado.
-- ============================================================================

set lock_timeout = '10s';

create or replace function conferir_nivel_do_no()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
     and new.parent_id is not distinct from old.parent_id
     and new.tipo = old.tipo then
    return new;
  end if;

  if new.tipo = 'area' and new.parent_id is not null then
    raise exception 'dois_niveis: área não fica dentro de outra.';
  end if;

  if new.tipo = 'atividade' and not exists (
    select 1 from areas where id = new.parent_id and tipo = 'area' and parent_id is null
  ) then
    raise exception 'dois_niveis: atividade fica direto dentro de uma área.';
  end if;

  return new;
end;
$$;

revoke execute on function conferir_nivel_do_no() from public;

create trigger areas_em_dois_niveis
  before insert or update of parent_id, tipo on areas
  for each row execute function conferir_nivel_do_no();

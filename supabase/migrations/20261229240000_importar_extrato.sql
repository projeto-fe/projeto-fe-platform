-- ============================================================================
-- Lançamentos a partir do extrato do banco (spec 0007).
--
-- importado_id identifica a linha do extrato: é o que impede a mesma
-- movimentação de entrar duas vezes quando o arquivo é enviado de novo.
-- ============================================================================

set lock_timeout = '10s';

alter table fin_lancamentos add column importado_id text check (length(importado_id) <= 300);

create unique index fin_lancamentos_importado_idx on fin_lancamentos (conta_id, importado_id)
  where importado_id is not null and excluido_em is null;

-- Tudo ou nada: cria os lançamentos novos e dá baixa nos que já estavam em
-- aberto. Devolve quantas linhas do extrato entraram.
create or replace function fin_importar_extrato(p_conta uuid, p_novos jsonb, p_baixas jsonb)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  criados integer;
  baixados integer;
begin
  if not e_do_financeiro() then
    raise exception 'Sem acesso ao financeiro.' using errcode = '42501';
  end if;

  insert into fin_lancamentos
    (tipo, descricao, valor, data, vencimento, pago_em, conta_id, categoria_id, importado_id)
  select n.tipo, n.descricao, n.valor, n.data, n.data, n.data, p_conta, n.categoria_id, n.importado_id
    from jsonb_to_recordset(p_novos) as n (
      tipo tipo_de_lancamento, descricao text, valor bigint, data date,
      categoria_id uuid, importado_id text)
  on conflict (conta_id, importado_id) where importado_id is not null and excluido_em is null
    do nothing;
  get diagnostics criados = row_count;

  update fin_lancamentos l
     set pago_em = b.data, conta_id = p_conta, importado_id = b.importado_id
    from jsonb_to_recordset(p_baixas) as b (id uuid, data date, importado_id text)
   where l.id = b.id and l.pago_em is null and l.cartao_id is null and l.excluido_em is null;
  get diagnostics baixados = row_count;

  return criados + baixados;
end;
$$;

revoke execute on function fin_importar_extrato(uuid, jsonb, jsonb) from public;
grant execute on function fin_importar_extrato(uuid, jsonb, jsonb) to authenticated;

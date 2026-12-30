#!/usr/bin/env bash
#
# Restaura a cópia num Postgres descartável e confere linha por linha.
# Backup que nunca voltou é suposição.
#
#   ./scripts/backup/conferir.sh <pasta>
#
set -euo pipefail

PASTA="$(cd "${1:?diga a pasta do backup}" && pwd)"
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PORTA="${PGTEST_PORT:-54331}"
SOCK="/tmp/pf-restaura-${PORTA}"
DADOS="$(mktemp -d "${TMPDIR:-/tmp}/pf-restaura.XXXXXX")"

limpar() {
  pg_ctl -D "$DADOS" stop -m immediate > /dev/null 2>&1 || true
  rm -rf "$DADOS" "$SOCK"
}
trap limpar EXIT

initdb -D "$DADOS" -U postgres --auth=trust > /dev/null
rm -rf "$SOCK"; mkdir -p "$SOCK"
pg_ctl -D "$DADOS" -o "-p ${PORTA} -k ${SOCK} -c listen_addresses=" -l "$DADOS/server.log" start > /dev/null
sleep 2
createdb -h "$SOCK" -p "$PORTA" -U postgres pf

export PGOPTIONS="-c client_min_messages=warning"
rodar() { psql -h "$SOCK" -p "$PORTA" -U postgres -d pf -v ON_ERROR_STOP=1 -q -t -A "$@"; }

rodar -f "$RAIZ/supabase/tests/00-stub-supabase.sql" > /dev/null
for arquivo in "$RAIZ"/supabase/migrations/*.sql; do rodar -f "$arquivo" > /dev/null; done

# as migrações semeiam catálogos; a cópia já os traz
rodar -c "do \$\$ declare t text; begin
  for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' loop
    execute 'truncate table ' || t || ' cascade';
  end loop; end \$\$;" > /dev/null

# o log do CI é público e o erro do Postgres cita o dado: sai só o código
PGOPTIONS="-c session_replication_role=replica -c client_min_messages=warning" \
  rodar -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f "$PASTA/dados.sql" > /dev/null

# conta as linhas de cada bloco COPY do arquivo e compara com o banco restaurado
ESPERADO="$(awk '/^COPY /{t=$2; n=0; d=1; next} d && /^\\\.$/{print t" "n; d=0; next} d{n++}' "$PASTA/dados.sql")"
[[ -n "$ESPERADO" ]] || { echo "A cópia não tem nenhuma tabela."; exit 1; }

while read -r tabela linhas; do
  voltou="$(rodar -c "select count(*) from $tabela")"
  [[ "$voltou" == "$linhas" ]] || { echo "$tabela: a cópia e o banco restaurado não batem."; exit 1; }
done <<< "$ESPERADO"

[[ "$(rodar -c 'select count(*) from public.perfis')" -gt 0 ]] || { echo "A cópia veio sem nenhum perfil."; exit 1; }
[[ -s "$PASTA/acessos.sql" ]] || { echo "Faltou o arquivo de acessos."; exit 1; }

echo "Cópia restaurada e conferida: $(wc -l <<< "$ESPERADO" | tr -d ' ') tabelas."

#!/usr/bin/env bash
#
# Copia os dados do banco para uma pasta.
#
#   SUPABASE_DB_URL=... ./scripts/backup/fazer.sh <pasta>
#
# O esquema não precisa de cópia: ele são as migrações deste repositório.
set -euo pipefail

DESTINO="${1:?diga a pasta de destino}"
: "${SUPABASE_DB_URL:?falta a conexão do banco}"
mkdir -p "$DESTINO"

pg_dump "$SUPABASE_DB_URL" --data-only --no-owner --schema=public -f "$DESTINO/dados.sql"
# quem entra no sistema: sem isto os perfis voltam sem login
pg_dump "$SUPABASE_DB_URL" --data-only --no-owner \
  --table=auth.users --table=auth.identities -f "$DESTINO/acessos.sql"

#!/usr/bin/env bash
#
# Cria o par de chaves do backup. Roda uma vez, na sua máquina.
# A que fecha vai para o repositório; a que abre NUNCA sai do seu computador.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PUBLICA="$RAIZ/scripts/backup/chave-publica.pem"
PRIVADA="${1:-$HOME/projeto-fe-backup-privada.pem}"

[[ ! -s "$PRIVADA" ]] || { echo "Já existe $PRIVADA. Não sobrescrevo: as cópias antigas dependem dela."; exit 1; }

echo "Escolha uma senha para a chave (4 caracteres no mínimo; use uma longa) e anote no cofre."
echo "O que você digitar não aparece na tela. É pedida duas vezes."
# tentativa que falha deixa arquivo vazio para trás
trap '[[ -s "$PRIVADA" ]] || rm -f "$PRIVADA" "$PUBLICA"' EXIT
openssl req -x509 -newkey rsa:4096 -days 36500 -subj "/CN=backup projeto fe" \
  -keyout "$PRIVADA" -out "$PUBLICA"
chmod 600 "$PRIVADA"

echo ""
echo "Chave que abre: $PRIVADA  (guarde uma cópia no cofre de senhas)"
echo "Chave que fecha: $PUBLICA"

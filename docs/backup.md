# Backup e restauração

Decisão na [ADR 0009](adr/0009-backup-por-export-agendado.md). Todo dia o banco é copiado,
restaurado num Postgres descartável para conferência, cifrado e guardado por 30 dias. Os arquivos
do Storage vão aos domingos e ficam 15 dias. Se falhar, o GitHub avisa por e-mail.

## Como o sigilo funciona

O repositório é público e qualquer pessoa com conta no GitHub baixa os artefatos. Por isso tudo
sai cifrado com uma chave pública (`scripts/backup/chave-publica.pem`). A chave que abre fica só
com quem administra: nem o CI nem um segredo vazado do GitHub abrem uma cópia.

**Perdeu a chave privada ou a senha dela, perdeu todos os backups.** Guarde os dois no cofre de
senhas.

## Configurar, uma vez

1. Na sua máquina, `./scripts/backup/gerar-chave.sh` e suba a `chave-publica.pem` por PR.
2. No ambiente `banco-producao` do GitHub, além de `SUPABASE_DB_URL`, crie `SUPABASE_URL` e
   `SUPABASE_SERVICE_ROLE_KEY`.
3. Em Actions, rode **Backup** manualmente e confira se passou.

O GitHub desliga agendamentos de repositório público parado há 60 dias; se isso acontecer, reative
na aba Actions.

## Restaurar

1. Baixe o artefato na aba Actions.
2. Abra (pede a senha da chave privada):

   ```bash
   openssl cms -decrypt -binary -inform DER -inkey ~/projeto-fe-backup-privada.pem -in banco.tar.gz.enc | tar -xz
   ```

3. Num projeto Supabase **novo**, crie o esquema com `supabase db push`.
4. Esvazie as tabelas de catálogo que as migrações semeiam (o `conferir.sh` mostra como) e carregue
   os acessos e depois os dados, com os gatilhos desligados:

   ```bash
   PGOPTIONS="-c session_replication_role=replica" psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f banco/acessos.sql -f banco/dados.sql
   ```

5. Recrie os arquivos enviando cada pasta de `arquivos/` para o bucket de mesmo nome.

O ensaio automático cobre os dados do sistema. Os passos 4 (acessos) e 5 ainda não foram ensaiados
num projeto Supabase de verdade.

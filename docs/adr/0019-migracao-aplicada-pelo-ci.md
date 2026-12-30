# ADR 0019: Migração aplicada pelo CI

- Status: aceito
- Data: 2026-12-29

## Contexto

O código vai para produção a cada merge; as migrações dependiam de alguém rodar um script. Telas
novas chegaram a ficar no ar sem as tabelas delas.

## Decisão

O push em `main` aplica as migrações (`supabase db push`), depois de passar por lint, tipos,
testes, build, testes de acesso num Postgres do zero, `npm audit` e busca de segredos. No PR,
migração que apaga dado, ou que edita uma já existente, é reprovada.

A conexão do banco é o segredo `SUPABASE_DB_URL` (Session Pooler) do ambiente `banco-producao`,
restrito à `main`. PR de fora não o alcança.

## Consequências

- A Vercel publica em paralelo, pela integração dela. Por alguns minutos o código novo pode estar
  no ar antes da tabela: tela nova precisa aguentar isso sem derrubar as antigas.
- Não há ambiente de homologação. O que segura um erro são os testes e a guarda de migração.
- Não há volta automática: desfazer é uma migração nova.

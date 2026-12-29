# ADR 0017: Contas de família e adolescente ficam fora da equipe

- Status: aceito
- Data: 2026-12-29

## Contexto

O portal passa a atender responsáveis e adolescentes. As políticas do banco liberam leitura para
quem tem perfil ativo, o que é correto para a equipe e inaceitável para quem é de fora.

## Decisão

- Conta de fora fica em `contas_portal`, sem linha em `perfis`. Ela não lê tabela nenhuma: o que vê
  vem das funções `portal_*`, coluna por coluna.
- O adolescente pode pedir o próprio cadastro numa tela pública. O pedido não cria conta nem
  cadastro. O responsável autoriza, a coordenação aprova, e só então sai o link para criar a senha.
- O responsável recebe o link da coordenação, já ligado às crianças dele.
- A tela pública limita pedidos por origem e o total de pendentes. O registro aberto do Supabase
  Auth continua desabilitado.

## Consequências

- Política nova continua fechada para contas de fora sem precisar lembrar delas.
- Cada informação nova para a família pede uma função própria.
- Um e-mail é da equipe ou do portal, nunca dos dois. Quem é da equipe e também é responsável usa
  outro e-mail para o portal.
- Quem usa o cliente de serviço no servidor precisa conferir a autorização em código.

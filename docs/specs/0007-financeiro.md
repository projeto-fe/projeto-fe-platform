# Spec 0007: Financeiro

- Status: primeira entrega implementada
- Data: 2026-12-29
- Origem: financeiro do Pilar, adaptado a um projeto social (spec 0006, fase 5)

## Quem acessa

Administrador e quem o administrador marcar como financeiro, em Pessoas e acessos. Vale no banco.

## O que tem

- **Lançamentos:** receita e despesa, parcelado (divide o valor) ou todo mês (repete), por mês de
  vencimento, com categoria, fornecedor ou doador, verba e área ou atividade.
- **Contas e cartões:** saldo por conta, transferência, fatura por cartão. Compra depois do
  fechamento cai na fatura seguinte; a conta só é debitada quando a fatura é paga.
- **Verbas:** dinheiro com destino certo. Cada uma mostra previsto, recebido, gasto, a pagar e o que
  sobra. Gastar além é sinalizado, não bloqueado.
- **Visão geral:** saldo, mês corrente, despesas por categoria e o que está vencido.

## Regras

- Dinheiro em centavo inteiro.
- Lançamento não é apagado: fica marcado com quando e quem excluiu.
- Fatura paga trava os lançamentos dela; desfaz-se o pagamento para corrigir.
- Somas são feitas no banco.

## Folha

Feita depois: `vinculos_da_equipe` marca voluntário ou remunerado, `fin_colaboradores` guarda o
salário (com ou sem acesso ao sistema) e `fin_gerar_folha` lança uma despesa por pessoa e por mês,
sem repetir. Sem encargos, férias ou décimo terceiro calculados.

## Relatórios

Aba onde se escolhe o relatório (lançamentos, resumo por conta e categoria, prestação de contas por
verba, por fornecedor e doador, folha) e o período, de até 24 meses, e se baixa em planilha. Os
lançamentos aceitam filtro por tipo, conta, categoria e verba. Abaixo ficam os extratos do banco
guardados por conta e mês.

## Lançar via extrato

Em Novo lançamento, "Via extrato bancário": lê OFX ou CSV (até 500 linhas), mostra cada movimentação
para conferir a categoria e lança todas de uma vez, como pagas na data do extrato. O que já está no
sistema não entra de novo: linha já importada é recusada pelo banco; lançamento em aberto de mesmo
valor recebe a baixa; o que parece já registrado (pago, transferência ou fatura) vem desmarcado. O
arquivo fica guardado em Relatórios. PDF não é lido.

## O que ficou para depois

Importação de planilha de outro sistema, anexar comprovante, rateio de um lançamento entre várias
áreas e campanhas ou acampamentos como centro de custo.

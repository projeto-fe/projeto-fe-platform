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

## O que ficou para depois

Folha dos colaboradores remunerados (depende do vínculo voluntário ou remunerado), importação de
planilha, exportar relatórios, anexar comprovante, rateio de um lançamento entre várias áreas e
campanhas ou acampamentos como centro de custo.

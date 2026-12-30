# Spec 0006: Plano de expansão do portal

- Status: fase 0, acessos da fase 1 e uso de imagem (fase 2, enviado pela equipe) implementados;
  acampamentos (fase 3) com inscrição, autorização e conferência por criança; famílias, moedas e
  mercadinho (fase 6) implementados; a família envia a autorização de imagem pelo portal e vê notas e
  acampamentos
- Data: 2026-12-29

## O que foi pedido

Famílias e crianças com acesso, matrícula em atividade pela própria criança, autorização de uso de
imagem, acampamentos, boletim, moeda Fé e mercadinho, financeiro (a partir do Pilar), avisos para
todos, colaboradores pagos e voluntários, e uma tela de Estrutura melhor.

## A trava que define a ordem

As políticas de leitura perguntam por `perfis` e `area_membros`, e qualquer conta com perfil ativo lê
todas as crianças. Por isso conta de família ou de adolescente **não tem perfil**: fica em
`contas_portal`, não lê tabela nenhuma e recebe só o que as funções `portal_*` devolvem (ADR 0017).
Os acessos vêm antes de tudo que envolve gente de fora.

## Fases

| Fase | Entrega | Depende de |
| --- | --- | --- |
| 0 | Estrutura em cards e tela de atividade em abas | nada |
| 1 | Perfis de acesso, famílias e vínculo da criança | decisões 1 e 2 |
| 2 | Documentos: uso de imagem e outras autorizações, com upload | fase 1 para a família enviar; a equipe pode enviar antes |
| 3 | Acampamentos, com checklist por criança | fase 2 |
| 4 | Boletim por bimestre | fase 1 para a família ver |
| 5 | Financeiro | decisão 4 |
| 6 | Moeda Fé e mercadinho | fase 1 e decisão 3 |
| 7 | Matrícula em atividade pela criança ou família | fase 1 |
| 8 | Avisos e notificações | fase 1 |

Fases 2 (só equipe), 3, 4 e 5 podem ser feitas sem esperar o acesso das famílias.

## Acessos

Papel de permissão e tipo de vínculo são coisas diferentes:

- **Permissão**: administrador, coordenação, equipe, família, criança. Coordenação continua valendo
  por área (ADR 0004).
- **Vínculo de quem é da equipe**: voluntário ou remunerado. Não muda o que a pessoa enxerga; alimenta
  a folha de pagamento no financeiro.

Família enxerga só as próprias crianças e a própria carteira. Criança enxerga só a si mesma e as
atividades abertas para inscrição. Nenhuma das duas lê a equipe, outras crianças ou o financeiro.

## Dois jeitos de entrar (6 a 17 anos)

O portal atende crianças e adolescentes. A ficha é uma só (`criancas`); o que muda é quem usa.

- **Sem celular (em geral os menores)**: o responsável tem a conta e vê um perfil para cada filho.
  Matrícula, autorizações, boletim e moedas são feitos no celular dele.
- **Adolescente com celular**: faz o próprio cadastro, mesmo que a família não participe do projeto.
  O cadastro nasce pendente e não enxerga nada até ser aprovado. Informa nome e contato do
  responsável, que assina a autorização; a coordenação aprova.
- **Passagem**: quando a criança ganha celular, recebe login ligado à ficha que já existe. Na
  aprovação de um cadastro novo, o portal aponta ficha parecida para não duplicar.

Família é opcional na ficha: adolescente sem família no projeto não fica bloqueado.

O cadastro próprio muda o ADR 0008 (só por convite) e exige um ADR novo, com limite de tentativas
na tela pública.

## Modelo de cada frente

- **Famílias**: `familias`, `familia_membros` (responsáveis e demais pessoas da casa, mesmo sem
  conta, para o total de pessoas), `criancas.familia_id`. Endereço passa a ser da família.
- **Documentos**: `documentos_modelo` (uso de imagem, saída para acampamento) e `documentos_crianca`
  (pendente, enviado aos pais, devolvido assinado, recusado, vencido) com arquivo em bucket privado.
  Revogação do uso de imagem fica registrada.
  Feito para uso de imagem, sem `documentos_modelo`: `documentos_crianca` guarda um acontecimento
  por linha e vale o mais recente. Toda a equipe vê a situação; termo e responsável, só a
  coordenação.
- **Acampamentos**: `acampamentos` (nome, local, datas, vagas, custo), `acampamento_participantes` e
  `acampamento_checklist` (itens definidos por acampamento, marcados por criança).
  Feito: `acampamentos`, `acampamento_participantes`, `acampamento_itens` e `acampamento_marcas`.
  A autorização é um tipo a mais em `documentos_crianca`. A família vê no portal o acampamento e a
  situação da saída.
- **Boletim**: `notas_escolares` (criança, ano, bimestre, matéria, nota em décimos inteiros) e a foto
  do boletim.
  Feito: `boletins` (um por criança, ano e bimestre, com a foto) e `notas_escolares`, dentro do
  cadastro da criança. Só a coordenação e a administração veem.
- **Moeda Fé**: extrato por família, evento imutável como o ADR 0003. Entra por ponto do IDE JOGAI ou
  por ajuda da família; sai por compra no mercadinho. Gastar moeda não tira ponto do ranking.
  Mercadinho: `itens` com preço e estoque, e registro de compra.
  Feito: 1 ponto = 1 moeda, saldo por família calculado dos pontos menos as compras (pode ficar
  negativo), `familias`, `familia_membros`, `familia_criancas`, `produtos`, `compras` e
  `compra_itens`. Ajuda da família soma moedas (`familia_ajudas`), em quantidade que a coordenação
  informa em cada registro.
- **Avisos**: `avisos` com público escolhido e leitura por pessoa. Primeiro a caixa de avisos no
  portal; depois notificação push no celular (no iPhone, só com o portal instalado na tela inicial).
  Feito: `avisos` e `avisos_lidos`, caixa da equipe em `/avisos` e no portal, e notificação no
  aparelho (Web Push). Ela vai sem conteúdo e avisa: aviso publicado (o público dele), pedido de
  inscrição (coordenação) e inscrição decidida (quem acompanha a criança).

## Financeiro, a partir do Pilar

| No Pilar | Aqui |
| --- | --- |
| Visão geral | Igual |
| Lançamentos (receitas, despesas, parcelas, recorrência) | Igual |
| Categorias | Igual, com plano de categorias de projeto social |
| Centros de custo e rateio | Áreas, atividades, acampamentos e campanhas |
| Carteira (contas, cartões, faturas, transferências) | Igual |
| Fornecedores | Igual |
| Clientes | Doadores e apoiadores |
| Folha de pagamento (com comissão por m²) | Só colaboradores remunerados, sem comissão |
| Importação de planilha, relatórios | Igual |
| Projetos, propostas, marcos de faturamento, obras | Não vem |

Valores em centavos, inteiro. Acesso só para administrador e quem for marcado como financeiro.
Exclusão é lógica, com registro na auditoria.

## Decisões em aberto

1. **Decidido:** o responsável autoriza e a coordenação aprova. A autorização assinada em papel é
   enviada como PDF ou foto.
2. **Matrícula em atividade** entra na hora ou a coordenação aprova? Recomendado: aprova, com vagas e
   faixa de idade por atividade.
3. **Moeda Fé**: quantas moedas vale um ponto, e ponto negativo tira moeda? Recomendado: 1 para 1,
   sem deixar o saldo ficar negativo.
4. **Decidido:** o instituto usa cartão de crédito e precisa prestar contas de verba carimbada.
   Ver [spec 0007](0007-financeiro.md).

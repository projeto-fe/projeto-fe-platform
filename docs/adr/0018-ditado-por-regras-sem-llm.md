# ADR 0018: Ditado entendido por regras, sem LLM

- Status: aceito
- Data: 2026-12-29
- Substitui: [ADR 0015](0015-ditado-identifica-crianca-atividade-motivo.md)

## Contexto

O ditado precisa entender mais de uma criança e mais de um motivo, e também servir à chamada. O
instituto não quer depender de um modelo de linguagem para isso: custa por uso, exige chave e manda
o nome de crianças para um terceiro.

## Decisão

A transcrição continua sendo a do navegador (ADR 0014). O texto é interpretado por regras em
`lib/ditado.ts`, no próprio aparelho: nomes da lista, verbos do catálogo de motivos e da chamada.
Numa ação de um lado só ("bateu em", "ajudou a Ana"), pontua quem fez. Na dúvida (dois nomes
iguais, motivo que não casa), o campo fica em branco. Nada é gravado sem confirmação.

## Consequências

- Sem custo por uso, sem chave, e o texto deixa de ir para um provedor de LLM. A transcrição do
  navegador segue como descrita no ADR 0014.
- Entende as construções previstas, não qualquer frase. Apelido e nome não cadastrado passam
  despercebidos, por isso a tela de conferência é obrigatória.
- Frase nova que falhar vira um caso em `lib/ditado.test.ts`.

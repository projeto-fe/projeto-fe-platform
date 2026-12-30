import { describe, expect, it } from "vitest";

import { entenderChamada, entenderLancamento } from "@/lib/ditado";

// Nomes fictícios. Os rótulos são os do catálogo inicial.
const criancas = [
  { id: "joao", nome_completo: "João Teste Silva" },
  { id: "pedro", nome_completo: "Pedro Teste Souza" },
  { id: "ana", nome_completo: "Ana Teste Lima" },
  { id: "mariar", nome_completo: "Maria Teste Rocha" },
  { id: "mariaa", nome_completo: "Maria Teste Alves" },
];
const motivos = [
  { id: "ajudou", rotulo: "Ajudou um colega" },
  { id: "organizou", rotulo: "Ajudou a organizar o espaço" },
  { id: "participou", rotulo: "Boa participação" },
  { id: "presenca", rotulo: "Presença na atividade" },
  { id: "linguagem", rotulo: "Linguagem inadequada" },
  { id: "desrespeito", rotulo: "Desrespeito com colega" },
];
const atividades = [{ id: "futebol", nome: "Futebol" }];

const pontos = (texto: string) =>
  entenderLancamento(texto, { criancas, motivos, atividades }).blocos.flatMap((b) =>
    b.criancaIds.map((id) => `${id}:${b.motivoId}`),
  );

describe("entenderLancamento", () => {
  it.each([
    ["o João brigou com o Pedro", ["joao:desrespeito", "pedro:desrespeito"]],
    ["o João e o Pedro brigaram", ["joao:desrespeito", "pedro:desrespeito"]],
    ["brigaram o João e o Pedro", ["joao:desrespeito", "pedro:desrespeito"]],
    ["o João bateu no Pedro", ["joao:desrespeito"]],
    ["o João ajudou a Ana", ["joao:ajudou"]],
    ["a Ana ajudou a arrumar e o Pedro brigou", ["ana:organizou", "pedro:desrespeito"]],
    ["o João brigou com o Pedro e a Ana participou", ["joao:desrespeito", "pedro:desrespeito", "ana:participou"]],
    ["o Pedro falou palavrão", ["pedro:linguagem"]],
    ["o João não brigou", []],
    ["a Maria Alves participou", ["mariaa:participou"]],
  ])("%s", (frase, esperado) => {
    expect(pontos(frase).sort()).toEqual([...esperado].sort());
  });

  it("não escolhe entre duas Marias e avisa o nome falado", () => {
    const resposta = entenderLancamento("a Maria brigou", { criancas, motivos, atividades });

    expect(resposta.blocos).toEqual([{ criancaIds: [], motivoId: "desrespeito" }]);
    expect(resposta.naoIdentificados).toEqual(["maria"]);
  });

  it("diz quem ficou de fora e reconhece a atividade", () => {
    const resposta = entenderLancamento("no futebol o João empurrou o Pedro", {
      criancas,
      motivos,
      atividades,
    });

    expect(resposta.deFora).toEqual(["pedro"]);
    expect(resposta.atividadeId).toBe("futebol");
  });
});

describe("entenderChamada", () => {
  const inscritas = criancas.slice(0, 3).map((c) => ({ id: c.id, nome: c.nome_completo }));
  const chamada = (texto: string) =>
    entenderChamada(texto, inscritas)
      .presencas.map((p) => `${p.criancaId}:${p.status}`)
      .sort();

  it.each([
    ["chegaram a Ana e o Pedro", ["ana:presente", "pedro:presente"]],
    ["o João faltou", ["joao:falta"]],
    ["o João não veio porque está doente", ["joao:falta_justificada"]],
    ["chegaram a Ana e o Pedro o João faltou", ["ana:presente", "joao:falta", "pedro:presente"]],
    ["chegou a Ana faltou o João", ["ana:presente", "joao:falta"]],
    ["todos vieram menos a Ana", ["ana:falta", "joao:presente", "pedro:presente"]],
    ["todo mundo veio", ["ana:presente", "joao:presente", "pedro:presente"]],
    ["o João faltou e o resto veio", ["ana:presente", "joao:falta", "pedro:presente"]],
  ])("%s", (frase, esperado) => {
    expect(chamada(frase)).toEqual(esperado);
  });
});

describe("apelido", () => {
  const turma = [
    { id: "carlos-a", nome: "Carlos Andrade Souza", apelido: "Carlinhos" },
    { id: "carlos-b", nome: "Carlos Barros Lima", apelido: null },
  ];

  it("acha pelo apelido quem o primeiro nome deixaria em dúvida", () => {
    expect(entenderChamada("chegou o Carlinhos", turma).presencas).toEqual([
      { criancaId: "carlos-a", status: "presente" },
    ]);
  });

  it("não conta a mesma criança duas vezes quando apelido e nome começam igual", () => {
    const bia = [{ id: "bia", nome: "Beatriz Alves", apelido: "Beatriz" }];
    expect(entenderChamada("a Beatriz faltou", bia)).toEqual({
      presencas: [{ criancaId: "bia", status: "falta" }],
      naoIdentificados: [],
    });
  });
});

import { describe, expect, it } from "vitest";

import { converter, lerPlanilha, sugerirColunas } from "./planilha";

const csv = [
  "Vencimento;Descrição;Valor;Tipo;Categoria;Fornecedor;Situação",
  "5/3/2026;Conta de luz;1.234,56;Despesa;Energia;Companhia Exemplo;Pago",
  "10/03/2026;Doação;R$ 50,00;Receita;;;Em aberto",
  "10/03/2026;Doação;R$ 50,00;Receita;;;Em aberto",
  ";Sem data;10,00;Despesa;;;",
].join("\n");

describe("planilha de outro sistema", () => {
  const planilha = lerPlanilha(csv)!;
  const colunas = sugerirColunas(planilha.titulos);
  const { linhas, recusadas } = converter(planilha, colunas, { tipo: "sinal", quitado: true });

  it("reconhece as colunas pelo título", () => {
    expect(colunas).toMatchObject({ data: 0, descricao: 1, valor: 2, tipo: 3, categoria: 4, parceiro: 5, situacao: 6, conta: -1 });
  });

  it("lê valor, data curta e situação", () => {
    expect(linhas[0]).toMatchObject({ data: "2026-03-05", valor: 123456, tipo: "despesa", pagoEm: "2026-03-05" });
    expect(linhas[1]).toMatchObject({ tipo: "receita", pagoEm: null, categoria: "Importado", parceiro: null });
  });

  it("separa linhas iguais e diz por que recusou", () => {
    expect(linhas[1].chave).not.toBe(linhas[2].chave);
    expect(recusadas).toEqual([{ numero: 5, motivo: "sem data" }]);
  });

  it("sem coluna de tipo, o sinal decide", () => {
    const simples = lerPlanilha("data,descricao,valor\n2026-01-02,Tarifa,-12.50")!;
    const r = converter(simples, sugerirColunas(simples.titulos), { tipo: "sinal", quitado: false });
    expect(r.linhas[0]).toMatchObject({ tipo: "despesa", valor: 1250, pagoEm: null });
  });
});

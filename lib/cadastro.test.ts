import { describe, expect, it } from "vitest";

import { idadeEm, pedidoDeCadastro } from "./cadastro";

describe("idadeEm", () => {
  it("só completa o ano no dia do aniversário", () => {
    expect(idadeEm("2014-05-10", new Date(2026, 4, 9))).toBe(11);
    expect(idadeEm("2014-05-10", new Date(2026, 4, 10))).toBe(12);
  });
});

describe("pedidoDeCadastro", () => {
  const base = {
    nome_completo: "Adolescente Fictício",
    email: "teen@exemplo.test",
    responsavel_nome: "Responsável Fictícia",
    responsavel_telefone: "(14) 90000-0000",
  };
  const anosAtras = (anos: number) => `${new Date().getFullYear() - anos}-01-01`;

  it("aceita de 6 a 17 anos e recusa fora disso", () => {
    expect(pedidoDeCadastro.safeParse({ ...base, data_nascimento: anosAtras(12) }).success).toBe(true);
    expect(pedidoDeCadastro.safeParse({ ...base, data_nascimento: anosAtras(4) }).success).toBe(false);
    expect(pedidoDeCadastro.safeParse({ ...base, data_nascimento: anosAtras(25) }).success).toBe(false);
  });
});

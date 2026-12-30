import { describe, expect, it } from "vitest";

import { paraCsv, tipoDoExtrato } from "./relatorio";

describe("paraCsv", () => {
  it("escreve centavos com vírgula e separa por ponto e vírgula", () => {
    expect(paraCsv([["Doação", 123456, -5, 0, null]])).toBe("\uFEFFDoação;1234,56;-0,05;0,00;\r\n");
  });

  it("protege separador, aspas e quebra de linha", () => {
    expect(paraCsv([['a;b "c"\nd']])).toBe('\uFEFF"a;b ""c""\nd"\r\n');
  });

  it("não deixa texto virar fórmula", () => {
    expect(paraCsv([["=1+1", "@x", "-2"]])).toBe("\uFEFF'=1+1;'@x;'-2\r\n");
  });
});

describe("tipoDoExtrato", () => {
  it("aceita os formatos que o banco exporta, pela extensão", () => {
    expect(tipoDoExtrato("Extrato Maio.OFX")).toBe("application/x-ofx");
    expect(tipoDoExtrato("maio.pdf")).toBe("application/pdf");
  });

  it("recusa o resto", () => {
    expect(tipoDoExtrato("pagina.html")).toBeNull();
    expect(tipoDoExtrato("sem-extensao")).toBeNull();
  });
});

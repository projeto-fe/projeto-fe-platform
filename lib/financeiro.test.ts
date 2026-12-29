import { describe, expect, it } from "vitest";

import { dividirEmParcelas, lerValor, somarMeses } from "./financeiro";

describe("lerValor", () => {
  it("lê o formato brasileiro em centavos", () => {
    expect(lerValor("1.234,56")).toBe(123456);
    expect(lerValor("R$ 80")).toBe(8000);
    expect(lerValor("0,5")).toBe(50);
    expect(lerValor("-10,00")).toBe(-1000);
  });

  it("recusa o que é ambíguo em vez de adivinhar", () => {
    expect(lerValor("12.50")).toBeNull();
    expect(lerValor("abc")).toBeNull();
    expect(lerValor("")).toBeNull();
  });
});

describe("parcelas", () => {
  it("não perde centavo na divisão", () => {
    expect(dividirEmParcelas(10000, 3)).toEqual([3334, 3333, 3333]);
  });

  it("não pula mês no fim do mês", () => {
    expect(somarMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(somarMeses("2026-01-31", 2)).toBe("2026-03-31");
    expect(somarMeses("2026-12-10", 1)).toBe("2027-01-10");
  });
});

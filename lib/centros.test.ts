import { describe, expect, it } from "vitest";

import { chaveDoCentro, colunasDoCentro, repartirNaProporcao } from "./centros";

const ID = "00000000-0000-0000-0000-000000000001";

describe("centro de custo", () => {
  it("vai e volta entre a escolha e as colunas", () => {
    expect(chaveDoCentro(colunasDoCentro(`campanha:${ID}`))).toBe(`campanha:${ID}`);
    expect(chaveDoCentro(colunasDoCentro(null))).toBe("");
  });

  it("reparte sem perder centavo", () => {
    expect(repartirNaProporcao([600, 400], 1000)).toEqual([600, 400]);
    expect(repartirNaProporcao([1, 1, 1], 100)).toEqual([34, 33, 33]);
  });
});

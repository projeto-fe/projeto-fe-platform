import { describe, expect, it } from "vitest";

import { formatarNota, lerNota } from "./notas";

describe("nota da escola", () => {
  it("aceita vírgula ou ponto e guarda em décimos", () => {
    expect(lerNota("7,5")).toBe(75);
    expect(lerNota("7.5")).toBe(75);
    expect(lerNota("10")).toBe(100);
    expect(lerNota("0")).toBe(0);
    expect(formatarNota(80)).toBe("8,0");
  });

  it("recusa o que passa de dez ou não é nota", () => {
    expect(lerNota("10,1")).toBeNull();
    expect(lerNota("7,55")).toBeNull();
    expect(lerNota("A")).toBeNull();
    expect(lerNota("-1")).toBeNull();
  });
});

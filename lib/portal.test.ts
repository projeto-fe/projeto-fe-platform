import { describe, expect, it } from "vitest";

import { porBimestre, rotuloDaSaida } from "./portal";

describe("porBimestre", () => {
  it("separa por ano e bimestre, na ordem que veio", () => {
    const blocos = porBimestre([
      { ano: 2026, bimestre: 2, materia: "Arte", nota: 90 },
      { ano: 2026, bimestre: 2, materia: "História", nota: 75 },
      { ano: 2026, bimestre: 1, materia: "Arte", nota: 80 },
    ]);
    expect(blocos.map((b) => [b.titulo, b.notas.length])).toEqual([
      ["2º bimestre de 2026", 2],
      ["1º bimestre de 2026", 1],
    ]);
  });
});

describe("rotuloDaSaida", () => {
  it("sem autorização registrada, avisa que falta", () => {
    expect(rotuloDaSaida(null)).toBe("Falta a autorização de saída");
    expect(rotuloDaSaida("enviada")).toBe("Falta a autorização de saída");
  });
});

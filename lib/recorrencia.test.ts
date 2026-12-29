import { describe, expect, it } from "vitest";

import { rotuloDaRecorrencia } from "@/lib/recorrencia";

const base = { dia_do_mes: null, semana_do_mes: null };

describe("rotuloDaRecorrencia", () => {
  it("concorda o gênero com o dia e não repete o ordinal", () => {
    expect(rotuloDaRecorrencia({ ...base, frequencia: "semanal", dia_semana: 6 })).toBe("Todo sábado");
    expect(rotuloDaRecorrencia({ ...base, frequencia: "semanal", dia_semana: 2 })).toBe("Toda terça");
    expect(
      rotuloDaRecorrencia({ ...base, frequencia: "mensal_ordinal", dia_semana: 2, semana_do_mes: 3 }),
    ).toBe("3ª terça do mês");
    expect(
      rotuloDaRecorrencia({ ...base, frequencia: "mensal_ordinal", dia_semana: 0, semana_do_mes: -1 }),
    ).toBe("Último domingo do mês");
  });
});

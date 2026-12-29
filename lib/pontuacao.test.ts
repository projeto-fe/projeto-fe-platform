import { describe, expect, it } from "vitest";

import { acharDuplicado, haQuantoTempo, type EventoRecente } from "@/lib/pontuacao";

function evento(parcial: Partial<EventoRecente>): EventoRecente {
  return {
    id: "e1",
    motivo_id: "briga",
    lancado_por: "u1",
    lancado_em: "2026-12-29T14:00:00Z",
    estorna_evento_id: null,
    ...parcial,
  };
}

describe("acharDuplicado", () => {
  it("devolve o mais novo com o mesmo motivo", () => {
    const eventos = [evento({}), evento({ id: "e2", lancado_em: "2026-12-29T14:05:00Z" })];

    expect(acharDuplicado(eventos, "briga")?.id).toBe("e2");
  });

  it("ignora motivo diferente", () => {
    expect(acharDuplicado([evento({ motivo_id: "ajudou" })], "briga")).toBeNull();
  });

  it("ignora lançamento já estornado", () => {
    const eventos = [evento({}), evento({ id: "e2", motivo_id: null, estorna_evento_id: "e1" })];

    expect(acharDuplicado(eventos, "briga")).toBeNull();
  });
});

describe("haQuantoTempo", () => {
  const agora = Date.parse("2026-12-29T14:05:30Z");

  it("diz agora mesmo abaixo de um minuto e conta os minutos depois", () => {
    expect(haQuantoTempo("2026-12-29T14:05:00Z", agora)).toBe("agora mesmo");
    expect(haQuantoTempo("2026-12-29T14:02:00Z", agora)).toBe("há 3 min");
  });
});

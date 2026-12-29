import { describe, expect, it } from "vitest";

import { resumirRamo, type NoDaEstrutura } from "@/lib/estrutura";

function no(parcial: Partial<NoDaEstrutura>): NoDaEstrutura {
  return {
    id: "x",
    nome: "x",
    parent_id: null,
    tipo: "area",
    descricao_horario: null,
    ativo: true,
    filhos: [],
    inscritos: 0,
    criancas: [],
    membros: [],
    horarios: [],
    temHistoricoDePresenca: false,
    ...parcial,
  };
}

describe("resumirRamo", () => {
  it("conta criança e pessoa repetidas uma vez só e ignora ramo desativado", () => {
    const ana = { usuario_id: "u1", nome: "Ana", papel: "voluntario" as const };
    const area = no({
      membros: [ana],
      filhos: [
        no({ tipo: "atividade", criancas: ["c1", "c2"], membros: [ana] }),
        no({ filhos: [no({ tipo: "atividade", criancas: ["c2", "c3"] })] }),
        no({ tipo: "atividade", ativo: false, criancas: ["c9"] }),
      ],
    });

    expect(resumirRamo(area)).toEqual({ atividades: 2, subareas: 1, criancas: 3, pessoas: 1 });
  });
});

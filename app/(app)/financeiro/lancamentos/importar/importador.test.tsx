import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { analisarExtrato, importarExtrato } from "./actions";
import { Importador } from "./importador";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./actions", () => ({ analisarExtrato: vi.fn(), importarExtrato: vi.fn(async () => ({ total: 2 })) }));

const linha = (chave: string, situacao: object) => ({
  chave,
  data: "2026-11-05",
  valor: -1000,
  descricao: chave,
  categoriaSugerida: "cat",
  situacao,
});

describe("Importador", () => {
  it("lança de uma vez o que é novo ou estava em aberto, e deixa de fora o que já existe", async () => {
    vi.mocked(analisarExtrato).mockResolvedValue({
      linhas: [
        linha("Padaria", { tipo: "novo" }),
        linha("Aluguel", { tipo: "baixa", id: "1", descricao: "Aluguel da sede" }),
        linha("Luz", { tipo: "registrado", descricao: "Conta de luz" }),
        linha("Água", { tipo: "importado" }),
      ] as never,
    });
    const pessoa = userEvent.setup();
    render(
      <Importador
        contas={[{ value: "conta:abc", label: "Banco" }]}
        categorias={{ receita: [], despesa: [{ value: "cat", label: "Alimentação" }] }}
      />,
    );

    await pessoa.upload(screen.getByLabelText(/Arquivo do banco/), new File(["x"], "extrato.ofx"));
    await pessoa.click(screen.getByRole("button", { name: "Ler extrato" }));
    await pessoa.click(await screen.findByRole("button", { name: "Lançar 2" }));

    const dados = vi.mocked(importarExtrato).mock.calls[0][0];
    expect(dados.get("conta_id")).toBe("abc");
    expect(JSON.parse(String(dados.get("escolhas"))).map((e: { chave: string }) => e.chave)).toEqual(["Padaria", "Aluguel"]);
  });
});

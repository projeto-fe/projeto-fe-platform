import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BotaoDeLancarPonto } from "./lancador";

const lancarPonto = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ lancarPonto }));

// O checkbox do Radix mede o próprio tamanho, e o jsdom não tem o observador.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe("lançamento repetido", () => {
  it("avisa e só envia a confirmação no segundo toque", async () => {
    lancarPonto
      .mockResolvedValueOnce({
        duplicado: { ids: ["e1"], avisos: ["Criança já recebeu este ponto."] },
      })
      .mockResolvedValueOnce({ sucesso: "Ponto lançado." });

    render(
      <BotaoDeLancarPonto
        criancas={[
          { id: "c1", nome_completo: "Criança Fictícia" },
          { id: "c2", nome_completo: "Outra Fictícia" },
        ]}
        motivos={[{ id: "m1", rotulo: "Brigou", valor: -5 }]}
        atividades={[]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Lançar ponto" }));
    fireEvent.click(screen.getByRole("button", { name: "Inserir manualmente" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Criança Fictícia" }));
    fireEvent.focus(screen.getByRole("searchbox"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Outra Fictícia" }));
    fireEvent.click(screen.getByRole("radio", { name: /Brigou/ }));
    fireEvent.click(screen.getByRole("button", { name: "Lançar 2 pontos" }));

    expect(await screen.findByText("Criança já recebeu este ponto.")).toBeInTheDocument();
    expect(lancarPonto.mock.calls[0][1].get("duplicado_visto")).toBeNull();
    expect(lancarPonto.mock.calls[0][1].getAll("item")).toEqual(["c1:m1", "c2:m1"]);

    const confirmar = screen.getByRole("button", { name: "Lançar mesmo assim" });
    await vi.waitFor(() => expect(confirmar).toBeEnabled());
    fireEvent.click(confirmar);

    await vi.waitFor(() => expect(lancarPonto).toHaveBeenCalledTimes(2));
    expect(lancarPonto.mock.calls[1][1].get("duplicado_visto")).toBe("e1");
  });
});

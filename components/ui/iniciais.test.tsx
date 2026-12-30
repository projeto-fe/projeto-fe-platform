import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Iniciais } from "./iniciais";

/** O estado que o navegador deixa numa imagem que falhou antes da hidratação. */
function simularImagem(complete: boolean, largura: number) {
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(complete);
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(largura);
}

describe("Iniciais", () => {
  afterEach(() => vi.restoreAllMocks());

  it("mostra iniciais quando a foto já falhou ao montar", () => {
    simularImagem(true, 0);
    render(<Iniciais nome="Criança Exemplo Um" foto="/fotos/criancas/x" />);
    expect(screen.getByText("CU")).toBeInTheDocument();
  });

  it("mantém a foto enquanto ela ainda está carregando", () => {
    simularImagem(false, 0);
    const { container } = render(<Iniciais nome="Criança Exemplo Um" foto="/fotos/criancas/x" />);
    expect(container.querySelector("img")).not.toBeNull();
    expect(screen.queryByText("CU")).toBeNull();
  });
});

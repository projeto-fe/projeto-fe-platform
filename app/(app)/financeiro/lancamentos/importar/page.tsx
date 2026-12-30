import type { Metadata } from "next";

import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";

import { carregarOpcoes } from "../../dados";
import { PaginaDoFinanceiro } from "../../pecas";
import { Importador } from "./importador";

export const metadata: Metadata = { title: "Lançar via extrato" };

export default async function Importar() {
  await exigirFinanceiro();
  const { opcoes, contasSimples } = await carregarOpcoes();

  return (
    <PaginaDoFinanceiro atual="lancamentos">
      <Importador contas={contasSimples} categorias={opcoes.categorias} />
    </PaginaDoFinanceiro>
  );
}

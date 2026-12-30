import type { Metadata } from "next";

import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";

import { carregarOpcoes } from "../../dados";
import { PaginaDoFinanceiro } from "../../pecas";
import { ImportadorDePlanilha } from "./importador";

export const metadata: Metadata = { title: "Importar planilha" };

export default async function Planilha() {
  await exigirFinanceiro();
  const { contasSimples } = await carregarOpcoes();

  return (
    <PaginaDoFinanceiro atual="lancamentos">
      <ImportadorDePlanilha contas={contasSimples} />
    </PaginaDoFinanceiro>
  );
}

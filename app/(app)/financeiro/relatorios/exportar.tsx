"use client";

import { Download } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { CampoSelecao, GradeDeCampos } from "@/components/ui/campo";

import type { Opcao } from "../dialogos";
import { RELATORIOS } from "./tipos";

type Props = {
  meses: Opcao[];
  mesInicial: string;
  contas: Opcao[];
  categorias: Opcao[];
  verbas: Opcao[];
};

export function Exportar({ meses, mesInicial, contas, categorias, verbas }: Props) {
  const [relatorio, setRelatorio] = React.useState<string>("lancamentos");
  const todos = (label: string, opcoes: Opcao[]) => [{ value: "", label }, ...opcoes];

  return (
    // formulário comum: o navegador baixa o arquivo sem sair da página
    <form action="/financeiro/relatorios/baixar" method="get" className="flex flex-col gap-4 border-t border-line p-4">
      <GradeDeCampos>
        <CampoSelecao id="relatorio" name="relatorio" rotulo="Relatório" colunas={12} value={relatorio} onValueChange={setRelatorio} opcoes={[...RELATORIOS]} />
        <CampoSelecao id="de" name="de" rotulo="De" colunas={6} defaultValue={mesInicial} opcoes={meses} />
        <CampoSelecao id="ate" name="ate" rotulo="Até" colunas={6} defaultValue={mesInicial} opcoes={meses} />
        {relatorio === "lancamentos" ? (
          <>
            <CampoSelecao
              id="tipo"
              name="tipo"
              rotulo="Tipo"
              colunas={6}
              defaultValue=""
              opcoes={todos("Todos", [
                { value: "Receita", label: "Receitas" },
                { value: "Despesa", label: "Despesas" },
                { value: "Transferência", label: "Transferências" },
              ])}
            />
            <CampoSelecao id="conta" name="conta" rotulo="Conta ou cartão" colunas={6} defaultValue="" opcoes={todos("Todas", contas)} />
            <CampoSelecao id="categoria" name="categoria" rotulo="Categoria" colunas={6} defaultValue="" opcoes={todos("Todas", categorias)} />
            <CampoSelecao id="verba" name="verba" rotulo="Verba" colunas={6} defaultValue="" opcoes={todos("Todas", verbas)} />
          </>
        ) : null}
      </GradeDeCampos>
      <Button type="submit" className="w-fit">
        <Download aria-hidden /> Baixar planilha
      </Button>
      <span className="text-sm text-ink-muted">Abre no Excel.</span>
    </form>
  );
}

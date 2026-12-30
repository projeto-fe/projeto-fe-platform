import { NextResponse } from "next/server";

import { dataCurta, mesValido, somarMeses } from "@/lib/financeiro";
import { paraCsv, type Celula } from "@/lib/relatorio";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { lancamentosDoMes, resumoDoMes } from "../dados";

/** /financeiro/contador/relatorio?mes=2026-11&tipo=lancamentos|resumo */
export async function GET(requisicao: Request) {
  await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return new NextResponse(null, { status: 404 });

  const busca = new URL(requisicao.url).searchParams;
  const mes = mesValido(busca.get("mes") ?? undefined);
  const inicio = `${mes}-01`;
  const fim = somarMeses(inicio, 1);
  const supabase = await criarClienteDoServidor();

  const resumo = busca.get("tipo") === "resumo";
  let linhas: Celula[][];
  if (resumo) {
    const { contas, categorias } = await resumoDoMes(supabase, inicio);
    linhas = [
      ["Conta", "Saldo inicial", "Entradas", "Saídas", "Saldo final"],
      ...contas.map((c) => [c.nome, c.saldo_inicial, c.entradas, c.saidas, c.saldo_final]),
      [],
      ["Tipo", "Categoria", "Total"],
      ...categorias.map((c) => [c.tipo === "receita" ? "Receita" : "Despesa", c.categoria, c.total]),
    ];
  } else {
    linhas = [
      ["Pago em", "Vencimento", "Tipo", "Descrição", "Categoria", "Fornecedor ou doador", "Conta ou cartão", "Verba", "Área", "Valor", "Situação"],
      ...(await lancamentosDoMes(supabase, inicio, fim)).map((l) => [
        l.pagoEm ? dataCurta(l.pagoEm) : "",
        dataCurta(l.vencimento),
        l.tipo,
        l.descricao,
        l.categoria,
        l.parceiro,
        l.origem,
        l.verba,
        l.area,
        l.valor,
        l.pagoEm ? "Quitado" : "Em aberto",
      ]),
    ];
  }

  return new NextResponse(paraCsv(linhas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${resumo ? "resumo" : "lancamentos"}-${mes}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

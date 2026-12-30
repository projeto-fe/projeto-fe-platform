import { NextResponse } from "next/server";

import { mesValido, somarMeses } from "@/lib/financeiro";
import { paraCsv } from "@/lib/relatorio";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { montarRelatorio } from "../dados";
import { MAXIMO_DE_MESES, RELATORIOS } from "../tipos";

/** /financeiro/relatorios/baixar?relatorio=lancamentos&de=2026-01&ate=2026-11 */
export async function GET(requisicao: Request) {
  await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return new NextResponse(null, { status: 404 });

  const busca = new URL(requisicao.url).searchParams;
  const relatorio = RELATORIOS.find((r) => r.value === busca.get("relatorio"))?.value;
  if (!relatorio) return new NextResponse(null, { status: 404 });

  const [de, ate] = [mesValido(busca.get("de") ?? undefined), mesValido(busca.get("ate") ?? undefined)].sort();
  const meses: string[] = [];
  for (let m = `${de}-01`; m <= `${ate}-01`; m = somarMeses(m, 1)) meses.push(m);
  if (meses.length > MAXIMO_DE_MESES) {
    return new NextResponse(`Escolha um período de até ${MAXIMO_DE_MESES} meses.`, { status: 400 });
  }

  const filtro = (nome: string) => busca.get(nome) || undefined;
  const linhas = await montarRelatorio(await criarClienteDoServidor(), relatorio, meses, {
    tipo: filtro("tipo"),
    conta: filtro("conta"),
    categoria: filtro("categoria"),
    verba: filtro("verba"),
  });

  const periodo = de === ate ? de : `${de}-a-${ate}`;
  return new NextResponse(paraCsv(linhas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${relatorio}-${periodo}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

import type { Metadata } from "next";
import { CircleCheck, PieChart } from "lucide-react";
import Link from "next/link";

import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaDeResumo, Indicador } from "@/components/ui/indicador";
import { Barra, Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { dataCurta, formatarValor, hojeEmSaoPaulo, nomeDoMes } from "@/lib/financeiro";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { PaginaDoFinanceiro } from "./pecas";

export const metadata: Metadata = { title: "Financeiro" };

type Resumo = { tipo: "receita" | "despesa"; categoria: string; quitado: boolean; total: number };

export default async function VisaoGeral() {
  await exigirFinanceiro();
  const supabase = await criarClienteDoServidor();
  const hoje = hojeEmSaoPaulo();

  const [resumo, saldos, vencidos] = await Promise.all([
    supabase.rpc("fin_resumo_do_mes", { p_mes: hoje }),
    supabase.rpc("fin_saldos"),
    supabase
      .from("fin_extrato")
      .select("id, tipo, descricao, valor, vencimento")
      .is("quitado_em", null)
      .lt("vencimento", hoje)
      .order("vencimento")
      .limit(20),
  ]);
  if (resumo.error || saldos.error) throw new Error("Não foi possível carregar o financeiro.");

  const linhas = (resumo.data ?? []) as Resumo[];
  const soma = (tipo: Resumo["tipo"], quitado: boolean) =>
    linhas.filter((l) => l.tipo === tipo && l.quitado === quitado).reduce((t, l) => t + l.total, 0);
  const saldo = ((saldos.data ?? []) as { saldo: number }[]).reduce((t, s) => t + s.saldo, 0);

  const porCategoria = new Map<string, number>();
  for (const l of linhas) {
    if (l.tipo === "despesa") porCategoria.set(l.categoria, (porCategoria.get(l.categoria) ?? 0) + l.total);
  }
  const categorias = [...porCategoria].sort((a, b) => b[1] - a[1]);
  const maior = categorias[0]?.[1] ?? 0;

  return (
    <PaginaDoFinanceiro atual="visao">
      <FaixaDeResumo>
        <Indicador rotulo="Saldo nas contas" valor={formatarValor(saldo)} href="/financeiro/carteira" />
        <Indicador rotulo="Recebido no mês" valor={formatarValor(soma("receita", true))} detalhe={`a receber ${formatarValor(soma("receita", false))}`} />
        <Indicador rotulo="Pago no mês" valor={formatarValor(soma("despesa", true))} detalhe={`a pagar ${formatarValor(soma("despesa", false))}`} />
        <Indicador
          rotulo="Resultado previsto"
          valor={formatarValor(soma("receita", true) + soma("receita", false) - soma("despesa", true) - soma("despesa", false))}
          detalhe={nomeDoMes(hoje.slice(0, 7))}
        />
      </FaixaDeResumo>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle>Despesas do mês por categoria</CardTitle>
          </CardHeader>
          {categorias.length === 0 ? (
            <EstadoVazio compacto icone={PieChart} titulo="Nenhuma despesa neste mês" />
          ) : (
            <Lista className="border-t border-line">
              {categorias.map(([nome, total]) => (
                <Linha key={nome}>
                  <LinhaTexto principal={nome} />
                  <Barra proporcao={total / maior} />
                  <span className="w-24 text-right tabular-nums">{formatarValor(total)}</span>
                </Linha>
              ))}
            </Lista>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Vencidos e em aberto</CardTitle>
          </CardHeader>
          {(vencidos.data ?? []).length === 0 ? (
            <EstadoVazio compacto icone={CircleCheck} titulo="Nada vencido" />
          ) : (
            <Lista className="border-t border-line">
              {(vencidos.data ?? []).map((v) => (
                <Linha key={v.id}>
                  <Link href={`/financeiro/lancamentos?mes=${v.vencimento.slice(0, 7)}`} className="min-w-0 flex-1">
                    <LinhaTexto principal={v.descricao} secundario={`${v.tipo === "receita" ? "A receber" : "A pagar"} · venceu em ${dataCurta(v.vencimento)}`} />
                  </Link>
                  <span className="tabular-nums">{formatarValor(v.valor)}</span>
                </Linha>
              ))}
            </Lista>
          )}
        </Card>
      </div>
    </PaginaDoFinanceiro>
  );
}

import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, Download, Landmark, Trash2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { dataCurta, formatarValor, hojeEmSaoPaulo, mesValido, nomeDoMes, somarMeses } from "@/lib/financeiro";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { PaginaDoFinanceiro } from "../pecas";
import { excluirExtrato } from "./actions";
import { resumoDoMes } from "./dados";
import { EnviarExtrato } from "./envio";

export const metadata: Metadata = { title: "Contador" };

export default async function Contador({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirFinanceiro();
  // o contador recebe o mês que fechou, então abre no anterior
  const mes = mesValido((await searchParams).mes ?? somarMeses(hojeEmSaoPaulo(), -1).slice(0, 7));
  const inicio = `${mes}-01`;
  const supabase = await criarClienteDoServidor();

  const [{ contas, todasAsContas }, extratos] = await Promise.all([
    resumoDoMes(supabase, inicio),
    supabase
      .from("fin_extratos_bancarios")
      .select("id, conta_id, nome_arquivo, enviado_em")
      .eq("mes", inicio)
      .is("excluido_em", null)
      .order("enviado_em"),
  ]);
  if (extratos.error) throw new Error("Não foi possível carregar os extratos.");

  const doBanco = todasAsContas.filter(
    (c) => c.tipo === "banco" && (c.ativo || extratos.data.some((e) => e.conta_id === c.id)),
  );
  const mesVizinho = (passo: number) => `/financeiro/contador?mes=${somarMeses(inicio, passo).slice(0, 7)}`;
  const relatorio = (tipo: string) => `/financeiro/contador/relatorio?mes=${mes}&tipo=${tipo}`;

  return (
    <PaginaDoFinanceiro atual="contador">
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="outline" size="icon">
          <Link href={mesVizinho(-1)} aria-label="Mês anterior">
            <ChevronLeft aria-hidden />
          </Link>
        </Button>
        <h2 className="text-md font-semibold first-letter:uppercase">{nomeDoMes(mes)}</h2>
        <Button asChild variant="outline" size="icon">
          <Link href={mesVizinho(1)} aria-label="Próximo mês">
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Extratos do banco</CardTitle>
        </CardHeader>
        {doBanco.length === 0 ? (
          <EstadoVazio
            compacto
            icone={Landmark}
            titulo="Nenhuma conta de banco"
            descricao="Cadastre a conta em Contas e cartões para enviar o extrato."
          />
        ) : (
          <Lista className="border-t border-line">
            {doBanco.map((conta) => {
              const arquivos = extratos.data.filter((e) => e.conta_id === conta.id);
              return (
                <Linha key={conta.id} className="flex-wrap py-3">
                  <LinhaTexto principal={conta.nome} secundario={arquivos.length ? undefined : "Sem extrato neste mês"} />
                  <span className="ml-auto">
                    <EnviarExtrato contaId={conta.id} conta={conta.nome} mes={mes} />
                  </span>
                  {arquivos.length > 0 ? (
                    <ul className="flex basis-full flex-col gap-1">
                      {arquivos.map((a) => (
                        <li key={a.id} className="flex items-center gap-2 text-sm">
                          <a
                            href={`/financeiro/contador/extrato/${a.id}`}
                            className="min-w-0 truncate font-semibold text-brand-ink underline"
                          >
                            {a.nome_arquivo}
                          </a>
                          <span className="shrink-0 text-ink-muted">
                            enviado em {dataCurta(a.enviado_em.slice(0, 10))}
                          </span>
                          <Confirmacao
                            titulo="Excluir este extrato?"
                            descricao="Ele sai desta lista e não vai mais poder ser baixado por aqui."
                            rotuloConfirmar="Excluir"
                            perigoso
                            acao={excluirExtrato}
                            campos={{ id: a.id }}
                            mensagemDeSucesso="Extrato excluído."
                          >
                            <Button variant="ghost" size="icon" className="ml-auto" aria-label={`Excluir ${a.nome_arquivo}`}>
                              <Trash2 aria-hidden />
                            </Button>
                          </Confirmacao>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Linha>
              );
            })}
          </Lista>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Relatórios para o contador</CardTitle>
        </CardHeader>
        {contas.length > 0 ? (
          <Lista className="border-t border-line">
            {contas.map((c) => (
              <Linha key={c.conta_id}>
                <LinhaTexto
                  principal={c.nome}
                  secundario={`Começou com ${formatarValor(c.saldo_inicial)} · entrou ${formatarValor(c.entradas)} · saiu ${formatarValor(c.saidas)}`}
                />
                <span className="ml-auto font-semibold tabular-nums">{formatarValor(c.saldo_final)}</span>
              </Linha>
            ))}
          </Lista>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-4">
          <Button asChild>
            <a href={relatorio("lancamentos")}>
              <Download aria-hidden /> Lançamentos do mês
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={relatorio("resumo")}>
              <Download aria-hidden /> Resumo por conta e categoria
            </a>
          </Button>
          <span className="basis-full text-sm text-ink-muted">
            Planilhas que abrem no Excel. Confira o saldo final de cada conta com o extrato antes de enviar.
          </span>
        </div>
      </Card>
    </PaginaDoFinanceiro>
  );
}

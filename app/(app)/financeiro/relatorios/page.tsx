import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, Landmark, Trash2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { dataCurta, formatarValor, hojeEmSaoPaulo, mesValido, nomeDoMes, somarMeses } from "@/lib/financeiro";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { carregarOpcoes } from "../dados";
import { PaginaDoFinanceiro } from "../pecas";
import { excluirExtrato } from "./actions";
import { resumoDoMes, totaisPorCentro } from "./dados";
import { EnviarExtrato } from "./envio";
import { Exportar } from "./exportar";
import { MAXIMO_DE_MESES } from "./tipos";

export const metadata: Metadata = { title: "Relatórios" };

export default async function Relatorios({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirFinanceiro();
  // relatório costuma ser do mês que fechou, então abre no anterior
  const mes = mesValido((await searchParams).mes ?? somarMeses(hojeEmSaoPaulo(), -1).slice(0, 7));
  const inicio = `${mes}-01`;
  const supabase = await criarClienteDoServidor();

  const [{ contas, todasAsContas }, extratos, { opcoes }, centros] = await Promise.all([
    resumoDoMes(supabase, inicio),
    supabase
      .from("fin_extratos_bancarios")
      .select("id, conta_id, nome_arquivo, enviado_em")
      .eq("mes", inicio)
      .is("excluido_em", null)
      .order("enviado_em"),
    carregarOpcoes(),
    // sem a migração do rateio aplicada, o cartão dos centros só não aparece
    totaisPorCentro(supabase, inicio, somarMeses(inicio, 1)).catch(() => []),
  ]);
  if (extratos.error) throw new Error("Não foi possível carregar os extratos.");

  const doBanco = todasAsContas.filter(
    (c) => c.tipo === "banco" && (c.ativo || extratos.data.some((e) => e.conta_id === c.id)),
  );
  const saldoDe = (id: string) => {
    const c = contas.find((x) => x.conta_id === id);
    return c && `Entrou ${formatarValor(c.entradas)} · saiu ${formatarValor(c.saidas)} · saldo final ${formatarValor(c.saldo_final)}`;
  };
  const mesVizinho = (passo: number) => `/financeiro/relatorios?mes=${somarMeses(inicio, passo).slice(0, 7)}`;
  const atual = `${hojeEmSaoPaulo().slice(0, 7)}-01`;
  const meses = Array.from({ length: MAXIMO_DE_MESES }, (_, i) => somarMeses(atual, -i).slice(0, 7)).map((m) => ({
    value: m,
    label: nomeDoMes(m),
  }));
  const semPrefixo = (lista: { value: string; label: string }[]) =>
    lista.map((o) => ({ ...o, value: o.value.split(":")[1] }));

  return (
    <PaginaDoFinanceiro atual="relatorios">
      <Card>
        <CardHeader>
          <CardTitle>Exportar relatório</CardTitle>
        </CardHeader>
        <Exportar
          meses={meses}
          mesInicial={meses.some((m) => m.value === mes) ? mes : meses[0].value}
          contas={semPrefixo([...opcoes.contas, ...opcoes.cartoes])}
          categorias={[...opcoes.categorias.receita, ...opcoes.categorias.despesa]}
          verbas={opcoes.verbas}
        />
      </Card>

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

      {centros.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Por centro de custo</CardTitle>
          </CardHeader>
          <Lista className="border-t border-line">
            {centros.map((c) => (
              <Linha key={c.centro} className="flex-wrap py-3">
                <LinhaTexto principal={c.centro} />
                {c.receita ? <span className="text-sm font-semibold text-positive-strong tabular-nums">+ {formatarValor(c.receita)}</span> : null}
                {c.despesa ? <span className="text-sm font-semibold tabular-nums">− {formatarValor(c.despesa)}</span> : null}
              </Linha>
            ))}
          </Lista>
        </Card>
      ) : null}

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
                  <LinhaTexto
                    principal={conta.nome}
                    secundario={[saldoDe(conta.id), arquivos.length ? "" : "Sem extrato neste mês"].filter(Boolean).join(" · ")}
                  />
                  <span className="ml-auto">
                    <EnviarExtrato contaId={conta.id} conta={conta.nome} mes={mes} />
                  </span>
                  {arquivos.length > 0 ? (
                    <ul className="flex basis-full flex-col gap-1">
                      {arquivos.map((a) => (
                        <li key={a.id} className="flex items-center gap-2 text-sm">
                          <a
                            href={`/financeiro/relatorios/extrato/${a.id}`}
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
    </PaginaDoFinanceiro>
  );
}

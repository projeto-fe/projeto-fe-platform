import type { Metadata } from "next";
import { Check, ChevronLeft, ChevronRight, Pencil, Receipt, Trash2 } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { chaveDoCentro, type ColunasDoCentro } from "@/lib/centros";
import { dataCurta, formatarValor, mesValido, nomeDoMes, somarMeses } from "@/lib/financeiro";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { excluirLancamento } from "../actions";
import { carregarOpcoes } from "../dados";
import { DialogoDeLancamento, DialogoDeQuitacao, DialogoDeRateio } from "../dialogos";
import { PaginaDoFinanceiro } from "../pecas";
import { Comprovantes } from "./comprovantes";
import { NovoLancamento } from "./novo";

export const metadata: Metadata = { title: "Lançamentos" };

export default async function Lancamentos({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirFinanceiro();
  const mes = mesValido((await searchParams).mes);
  const inicio = `${mes}-01`;
  const supabase = await criarClienteDoServidor();

  const [{ data, error }, { opcoes, contasSimples, nomes }] = await Promise.all([
    supabase
      .from("fin_extrato")
      .select("*")
      .gte("vencimento", inicio)
      .lt("vencimento", somarMeses(inicio, 1))
      .order("vencimento")
      .order("criado_em"),
    carregarOpcoes(),
  ]);
  if (error) throw new Error("Não foi possível carregar os lançamentos.");
  const linhas = data ?? [];
  const ids = linhas.map((l) => l.id);
  // sem a migração dos anexos aplicada, estas consultas falham e a lista segue sem eles
  const [rateios, comprovantes] = await Promise.all([
    supabase.from("fin_rateios").select("lancamento_id, area_id, acampamento_id, campanha_id, valor").in("lancamento_id", ids),
    supabase.from("fin_comprovantes").select("id, lancamento_id, nome_arquivo").in("lancamento_id", ids).is("excluido_em", null).order("enviado_em"),
  ]);
  const nomeDoCentro = (c: ColunasDoCentro) =>
    nomes.get(c.area_id ?? c.acampamento_id ?? c.campanha_id ?? "");

  const novo = <NovoLancamento opcoes={opcoes} />;
  const mesVizinho = (passo: number) => `/financeiro/lancamentos?mes=${somarMeses(inicio, passo).slice(0, 7)}`;

  return (
    <PaginaDoFinanceiro atual="lancamentos" acao={novo}>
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
        {linhas.length === 0 ? (
          <EstadoVazio icone={Receipt} titulo="Nada neste mês" descricao="Receitas e despesas com vencimento aqui aparecem nesta lista." />
        ) : (
          <Lista>
            {linhas.map((l) => {
              const receita = l.tipo === "receita";
              const origem = l.cartao_id ? `cartao:${l.cartao_id}` : l.conta_id ? `conta:${l.conta_id}` : "";
              const partes = (rateios.data ?? []).filter((r) => r.lancamento_id === l.id);
              const centro = chaveDoCentro(l);
              return (
                <Linha key={l.id} className="flex-wrap py-3">
                  <LinhaTexto
                    className="basis-52"
                    principal={`${l.descricao}${l.parcelas ? ` (${l.parcela}/${l.parcelas})` : ""}`}
                    secundario={[
                      dataCurta(l.vencimento),
                      nomes.get(l.categoria_id),
                      nomes.get(l.cartao_id ?? l.conta_id),
                      nomes.get(l.verba_id),
                      partes.length
                        ? `rateado em ${partes.length} centros`
                        : nomeDoCentro(l),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                  <span className={`font-semibold tabular-nums ${receita ? "text-positive-strong" : ""}`}>
                    {receita ? "+" : "−"} {formatarValor(l.valor)}
                  </span>
                  <Badge variant={l.quitado_em ? "positive" : "warning"} ponto>
                    {l.quitado_em ? (receita ? "Recebido" : "Pago") : receita ? "A receber" : "A pagar"}
                  </Badge>

                  <span className="flex gap-1">
                    {!l.quitado_em && !l.cartao_id ? (
                      <DialogoDeQuitacao
                        id={l.id}
                        contaId={l.conta_id}
                        contas={contasSimples}
                        hoje={opcoes.hoje}
                        titulo={receita ? "Marcar como recebido" : "Marcar como pago"}
                        gatilho={
                          <Button variant="ghost" size="icon" aria-label={receita ? "Marcar como recebido" : "Marcar como pago"}>
                            <Check aria-hidden />
                          </Button>
                        }
                      />
                    ) : null}
                    {comprovantes.error ? null : (
                      <Comprovantes
                        lancamentoId={l.id}
                        descricao={l.descricao}
                        arquivos={(comprovantes.data ?? []).filter((c) => c.lancamento_id === l.id)}
                      />
                    )}
                    {rateios.error ? null : (
                      <DialogoDeRateio
                        id={l.id}
                        descricao={l.descricao}
                        total={l.valor}
                        centros={opcoes.centros}
                        temProximas={Boolean(l.grupo_id) && l.parcela < l.parcelas}
                        inicial={
                          partes.length
                            ? partes.map((p) => ({ centro: chaveDoCentro(p), valor: (p.valor / 100).toFixed(2).replace(".", ",") }))
                            : [
                                { centro, valor: (l.valor / 100).toFixed(2).replace(".", ",") },
                                { centro: "", valor: "" },
                              ]
                        }
                      />
                    )}
                    <DialogoDeLancamento
                      opcoes={opcoes}
                      valores={{
                        id: l.id,
                        tipo: l.tipo,
                        descricao: l.descricao,
                        valor: (l.valor / 100).toFixed(2).replace(".", ","),
                        data: l.data,
                        categoria_id: l.categoria_id,
                        origem,
                        pago: Boolean(l.pago_em),
                        parceiro_id: l.parceiro_id ?? "",
                        verba_id: l.verba_id ?? "",
                        centro,
                        rateado: partes.length > 0,
                      }}
                      gatilho={
                        <Button variant="ghost" size="icon" aria-label="Editar">
                          <Pencil aria-hidden />
                        </Button>
                      }
                    />
                    <Confirmacao
                      titulo="Excluir este lançamento?"
                      descricao="Ele sai das listas e das somas. O registro de quem excluiu fica guardado."
                      rotuloConfirmar="Excluir"
                      perigoso
                      acao={excluirLancamento}
                      campos={{ id: l.id }}
                      mensagemDeSucesso="Lançamento excluído."
                    >
                      <Button variant="ghost" size="icon" aria-label="Excluir">
                        <Trash2 aria-hidden />
                      </Button>
                    </Confirmacao>
                    {l.grupo_id && l.parcela < l.parcelas ? (
                      <Confirmacao
                        titulo="Excluir esta e as próximas?"
                        descricao="Só as que ainda não foram pagas saem. As pagas continuam."
                        rotuloConfirmar="Excluir em aberto"
                        perigoso
                        acao={excluirLancamento}
                        campos={{ id: l.id, grupo_id: l.grupo_id, parcela: String(l.parcela) }}
                        mensagemDeSucesso="Lançamentos excluídos."
                      >
                        <Button variant="ghost" size="sm">
                          e próximas
                        </Button>
                      </Confirmacao>
                    ) : null}
                  </span>
                </Linha>
              );
            })}
          </Lista>
        )}
      </Card>
    </PaginaDoFinanceiro>
  );
}

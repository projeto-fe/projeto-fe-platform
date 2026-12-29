import type { Metadata } from "next";
import { ArrowLeftRight, CreditCard, Landmark, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { dataCurta, formatarValor, hojeEmSaoPaulo, nomeDoMes } from "@/lib/financeiro";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { alternarCadastro, desfazerPagamento, excluirTransferencia } from "../actions";
import { DialogoDeCadastro, DialogoDeFatura, DialogoDeTransferencia, type CampoDoCadastro } from "../dialogos";
import { PaginaDoFinanceiro } from "../pecas";

export const metadata: Metadata = { title: "Contas e cartões" };

const CAMPOS_DA_CONTA: CampoDoCadastro[] = [
  { name: "nome", rotulo: "Nome", obrigatorio: true },
  { name: "tipo", rotulo: "Tipo", colunas: 6, opcoes: [{ value: "banco", label: "Conta no banco" }, { value: "caixa", label: "Dinheiro em caixa" }] },
  { name: "saldo_inicial", rotulo: "Saldo inicial (R$)", colunas: 6, tipo: "dinheiro", obrigatorio: true },
];

const CAMPOS_DO_CARTAO: CampoDoCadastro[] = [
  { name: "nome", rotulo: "Nome", obrigatorio: true },
  { name: "dia_fechamento", rotulo: "Dia que fecha", colunas: 4, tipo: "numero", obrigatorio: true },
  { name: "dia_vencimento", rotulo: "Dia que vence", colunas: 4, tipo: "numero", obrigatorio: true },
  { name: "limite", rotulo: "Limite (R$)", colunas: 4, tipo: "dinheiro" },
];

const reais = (centavos: number | null) => (centavos === null ? "" : (centavos / 100).toFixed(2).replace(".", ","));

function Arquivar({ tabela, id, ativo }: { tabela: "fin_contas" | "fin_cartoes"; id: string; ativo: boolean }) {
  return (
    <Confirmacao
      titulo={ativo ? "Arquivar?" : "Reativar?"}
      descricao={ativo ? "Some das listas de escolha. O histórico continua." : "Volta a aparecer nas listas de escolha."}
      rotuloConfirmar={ativo ? "Arquivar" : "Reativar"}
      acao={alternarCadastro}
      campos={{ tabela, id, ativo: ativo ? "nao" : "sim" }}
    >
      <Button variant="ghost" size="sm">
        {ativo ? "Arquivar" : "Reativar"}
      </Button>
    </Confirmacao>
  );
}

export default async function Carteira() {
  await exigirFinanceiro();
  const supabase = await criarClienteDoServidor();
  const hoje = hojeEmSaoPaulo();

  const [contas, saldos, cartoes, faturas, transferencias] = await Promise.all([
    supabase.from("fin_contas").select("*").order("ativo", { ascending: false }).order("nome"),
    supabase.rpc("fin_saldos"),
    supabase.from("fin_cartoes").select("*").order("ativo", { ascending: false }).order("nome"),
    supabase.rpc("fin_faturas"),
    supabase.from("fin_transferencias").select("*").is("excluido_em", null).order("data", { ascending: false }).limit(20),
  ]);
  if (contas.error || saldos.error || cartoes.error || faturas.error) {
    throw new Error("Não foi possível carregar a carteira.");
  }

  const saldoDe = new Map(((saldos.data ?? []) as { conta_id: string; saldo: number }[]).map((s) => [s.conta_id, s.saldo]));
  const nomeDe = new Map((contas.data ?? []).map((c) => [c.id, c.nome as string]));
  const contasAtivas = (contas.data ?? []).filter((c) => c.ativo).map((c) => ({ value: c.id, label: c.nome }));

  type Fatura = { cartao_id: string; fatura_mes: string; vencimento: string; total: number; pago_em: string | null };
  // em aberto todas; das pagas, só as três últimas
  const faturasDe = (cartaoId: string) => {
    const todas = ((faturas.data ?? []) as Fatura[])
      .filter((f) => f.cartao_id === cartaoId)
      .sort((a, b) => a.fatura_mes.localeCompare(b.fatura_mes));
    return [...todas.filter((f) => f.pago_em).slice(-3), ...todas.filter((f) => !f.pago_em)];
  };

  return (
    <PaginaDoFinanceiro atual="carteira">
      <Card>
        <CardHeader className="flex-wrap">
          <CardTitle>Contas</CardTitle>
          <span className="flex gap-2">
            {contasAtivas.length > 1 ? (
              <DialogoDeTransferencia
                contas={contasAtivas}
                hoje={hoje}
                gatilho={
                  <Button variant="outline" size="sm">
                    <ArrowLeftRight aria-hidden /> Transferir
                  </Button>
                }
              />
            ) : null}
            <DialogoDeCadastro
              titulo="Nova conta"
              tabela="fin_contas"
              campos={CAMPOS_DA_CONTA}
              valores={{ saldo_inicial: "0,00" }}
              gatilho={
                <Button size="sm">
                  <Plus aria-hidden /> Conta
                </Button>
              }
            />
          </span>
        </CardHeader>
        {(contas.data ?? []).length === 0 ? (
          <EstadoVazio compacto icone={Landmark} titulo="Nenhuma conta" descricao="Cadastre a conta do banco e o caixa para começar a lançar." />
        ) : (
          <Lista className="border-t border-line">
            {(contas.data ?? []).map((c) => (
              <Linha key={c.id} className="flex-wrap">
                <LinhaTexto principal={c.nome} secundario={`${c.tipo === "banco" ? "Banco" : "Caixa"}${c.ativo ? "" : " · arquivada"}`} />
                <span className="font-semibold tabular-nums">{formatarValor(saldoDe.get(c.id) ?? 0)}</span>
                <DialogoDeCadastro
                  titulo="Editar conta"
                  tabela="fin_contas"
                  campos={CAMPOS_DA_CONTA}
                  valores={{ id: c.id, nome: c.nome, tipo: c.tipo, saldo_inicial: reais(c.saldo_inicial) }}
                  gatilho={
                    <Button variant="ghost" size="sm">
                      Editar
                    </Button>
                  }
                />
                <Arquivar tabela="fin_contas" id={c.id} ativo={c.ativo} />
              </Linha>
            ))}
          </Lista>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cartões</CardTitle>
          <DialogoDeCadastro
            titulo="Novo cartão"
            tabela="fin_cartoes"
            campos={CAMPOS_DO_CARTAO}
            gatilho={
              <Button size="sm">
                <Plus aria-hidden /> Cartão
              </Button>
            }
          />
        </CardHeader>
        {(cartoes.data ?? []).length === 0 ? (
          <EstadoVazio compacto icone={CreditCard} titulo="Nenhum cartão" />
        ) : (
          <Lista className="border-t border-line">
            {(cartoes.data ?? []).map((c) => (
              <li key={c.id} className="flex flex-col">
                <div className="flex min-h-13 flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                  <LinhaTexto
                    principal={c.nome}
                    secundario={[`fecha dia ${c.dia_fechamento}`, `vence dia ${c.dia_vencimento}`, c.limite === null ? null : `limite ${formatarValor(c.limite)}`, c.ativo ? null : "arquivado"]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                  <DialogoDeCadastro
                    titulo="Editar cartão"
                    tabela="fin_cartoes"
                    campos={CAMPOS_DO_CARTAO}
                    valores={{ id: c.id, nome: c.nome, dia_fechamento: String(c.dia_fechamento), dia_vencimento: String(c.dia_vencimento), limite: reais(c.limite) }}
                    gatilho={
                      <Button variant="ghost" size="sm">
                        Editar
                      </Button>
                    }
                  />
                  <Arquivar tabela="fin_cartoes" id={c.id} ativo={c.ativo} />
                </div>
                <ul className="flex flex-col px-5 pb-3">
                  {faturasDe(c.id).map((f) => (
                    <li key={f.fatura_mes} className="flex flex-wrap items-center gap-3 py-1.5 text-sm">
                      <span className="min-w-0 flex-1">
                        Fatura de {nomeDoMes(f.fatura_mes.slice(0, 7))} · vence {dataCurta(f.vencimento)}
                      </span>
                      <span className="font-semibold tabular-nums">{formatarValor(f.total)}</span>
                      {f.pago_em ? (
                        <>
                          <Badge variant="positive" ponto>
                            Paga
                          </Badge>
                          <Confirmacao
                            titulo="Desfazer o pagamento?"
                            descricao="A fatura volta a ficar em aberto e o valor volta para a conta."
                            rotuloConfirmar="Desfazer"
                            perigoso
                            acao={desfazerPagamento}
                            campos={{ cartao_id: c.id, mes: f.fatura_mes }}
                          >
                            <Button variant="ghost" size="sm">
                              Desfazer
                            </Button>
                          </Confirmacao>
                        </>
                      ) : (
                        <DialogoDeFatura
                          cartaoId={c.id}
                          mes={f.fatura_mes}
                          contas={contasAtivas}
                          hoje={hoje}
                          titulo={`Pagar fatura de ${formatarValor(f.total)}`}
                          gatilho={
                            <Button variant="outline" size="sm">
                              Pagar
                            </Button>
                          }
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </Lista>
        )}
      </Card>

      {(transferencias.data ?? []).length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Últimas transferências</CardTitle>
          </CardHeader>
          <Lista className="border-t border-line">
            {(transferencias.data ?? []).map((t) => (
              <Linha key={t.id}>
                <LinhaTexto principal={`${nomeDe.get(t.de_conta_id)} → ${nomeDe.get(t.para_conta_id)}`} secundario={dataCurta(t.data)} />
                <span className="tabular-nums">{formatarValor(t.valor)}</span>
                <Confirmacao titulo="Excluir a transferência?" descricao="Os saldos das duas contas voltam atrás." rotuloConfirmar="Excluir" perigoso acao={excluirTransferencia} campos={{ id: t.id }}>
                  <Button variant="ghost" size="sm">
                    Excluir
                  </Button>
                </Confirmacao>
              </Linha>
            ))}
          </Lista>
        </Card>
      ) : null}
    </PaginaDoFinanceiro>
  );
}

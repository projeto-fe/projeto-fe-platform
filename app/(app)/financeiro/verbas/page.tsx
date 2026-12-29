import type { Metadata } from "next";
import { HandCoins, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardHeading, CardTitle } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { dataCurta, formatarValor } from "@/lib/financeiro";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { DialogoDeCadastro, type CampoDoCadastro } from "../dialogos";
import { PaginaDoFinanceiro } from "../pecas";

export const metadata: Metadata = { title: "Verbas" };

const CAMPOS: CampoDoCadastro[] = [
  { name: "nome", rotulo: "Nome da verba, doação ou edital", obrigatorio: true },
  { name: "financiador", rotulo: "Quem financia", colunas: 8 },
  { name: "valor_previsto", rotulo: "Valor previsto (R$)", colunas: 4, tipo: "dinheiro" },
  { name: "inicio", rotulo: "Início", colunas: 6, tipo: "data" },
  { name: "fim", rotulo: "Prazo final", colunas: 6, tipo: "data" },
];

type Soma = { verba_id: string; recebido: number; a_receber: number; gasto: number; comprometido: number };

export default async function Verbas() {
  await exigirFinanceiro();
  const supabase = await criarClienteDoServidor();

  const [verbas, somas] = await Promise.all([
    supabase.from("fin_verbas").select("*").order("ativo", { ascending: false }).order("nome"),
    supabase.rpc("fin_resumo_de_verbas"),
  ]);
  if (verbas.error || somas.error) throw new Error("Não foi possível carregar as verbas.");
  const somaDe = new Map(((somas.data ?? []) as Soma[]).map((s) => [s.verba_id, s]));

  return (
    <PaginaDoFinanceiro
      atual="verbas"
      acao={
        <DialogoDeCadastro
          titulo="Nova verba"
          tabela="fin_verbas"
          campos={CAMPOS}
          gatilho={
            <Button>
              <Plus aria-hidden /> Nova verba
            </Button>
          }
        />
      }
    >
      {(verbas.data ?? []).length === 0 ? (
        <Card>
          <EstadoVazio icone={HandCoins} titulo="Nenhuma verba" descricao="Cadastre o dinheiro que tem destino certo e marque a verba em cada lançamento." />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(verbas.data ?? []).map((v) => {
            const s = somaDe.get(v.id) ?? { recebido: 0, a_receber: 0, gasto: 0, comprometido: 0 };
            const saldo = s.recebido - s.gasto - s.comprometido;
            const itens = [
              ["Previsto", v.valor_previsto],
              ["Recebido", s.recebido],
              ["A receber", s.a_receber],
              ["Gasto", s.gasto],
              ["A pagar", s.comprometido],
            ].filter((i): i is [string, number] => i[1] !== null);
            return (
              <Card key={v.id}>
                <CardHeader>
                  <CardHeading>
                    <CardTitle>{v.nome}</CardTitle>
                    <CardDescription>
                      {[v.financiador, v.fim ? `até ${dataCurta(v.fim)}` : null, v.ativo ? null : "encerrada"].filter(Boolean).join(" · ")}
                    </CardDescription>
                  </CardHeading>
                  <Badge variant={saldo < 0 ? "negative" : "positive"} ponto>
                    {saldo < 0 ? "Gastou além" : "Sobra"} {formatarValor(Math.abs(saldo))}
                  </Badge>
                </CardHeader>
                <CardBody className="flex flex-col gap-3">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    {itens.map(([rotulo, valor]) => (
                      <div key={rotulo} className="flex justify-between gap-2">
                        <dt className="text-ink-muted">{rotulo}</dt>
                        <dd className="tabular-nums">{formatarValor(valor)}</dd>
                      </div>
                    ))}
                  </dl>
                  <DialogoDeCadastro
                    titulo="Editar verba"
                    tabela="fin_verbas"
                    campos={CAMPOS}
                    valores={{
                      id: v.id,
                      nome: v.nome,
                      financiador: v.financiador ?? "",
                      valor_previsto: v.valor_previsto === null ? "" : (v.valor_previsto / 100).toFixed(2).replace(".", ","),
                      inicio: v.inicio ?? "",
                      fim: v.fim ?? "",
                    }}
                    gatilho={
                      <Button variant="outline" size="sm" className="self-start">
                        Editar
                      </Button>
                    }
                  />
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </PaginaDoFinanceiro>
  );
}

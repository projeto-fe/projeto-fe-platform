import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, Plus, Users } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { dataCurta, formatarValor, mesValido, nomeDoMes, somarMeses } from "@/lib/financeiro";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { PaginaDoFinanceiro } from "../pecas";
import { gerarFolha } from "./actions";
import { DialogoDeColaborador, type Colaborador } from "./dialogo";

export const metadata: Metadata = { title: "Folha" };

export default async function Folha({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirFinanceiro();
  const mes = mesValido((await searchParams).mes);
  const supabase = await criarClienteDoServidor();

  const [colaboradores, lancadas, pessoas, vinculos] = await Promise.all([
    supabase.from("fin_colaboradores").select("id, perfil_id, nome, funcao, salario, dia_pagamento, ativo").order("nome"),
    supabase
      .from("fin_folha")
      .select("colaborador_id, lancamento:fin_lancamentos(valor, vencimento, pago_em, excluido_em)")
      .eq("competencia", `${mes}-01`),
    supabase.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("vinculos_da_equipe").select("perfil_id, vinculo"),
  ]);
  if (colaboradores.error || lancadas.error) throw new Error("Não foi possível carregar a folha.");

  type Lancamento = { valor: number; vencimento: string; pago_em: string | null; excluido_em: string | null };
  const doMes = new Map(
    (lancadas.data as unknown as { colaborador_id: string; lancamento: Lancamento }[])
      .filter((f) => f.lancamento && !f.lancamento.excluido_em)
      .map((f) => [f.colaborador_id, f.lancamento]),
  );
  const vinculoDe = new Map((vinculos.data ?? []).map((v) => [v.perfil_id, v.vinculo]));
  const lista = colaboradores.data as Colaborador[];
  const voluntario = (c: Colaborador) => Boolean(c.perfil_id) && vinculoDe.get(c.perfil_id) === "voluntario";
  const faltaLancar = lista.filter((c) => c.ativo && !voluntario(c) && !doMes.has(c.id));
  const total = [...doMes.values()].reduce((t, l) => t + l.valor, 0);
  const equipe = pessoas.data ?? [];
  const semSalario = equipe.filter(
    (p) => vinculoDe.get(p.id) === "remunerado" && !lista.some((c) => c.perfil_id === p.id),
  );
  const mesVizinho = (passo: number) => `/financeiro/folha?mes=${somarMeses(`${mes}-01`, passo).slice(0, 7)}`;

  return (
    <PaginaDoFinanceiro
      atual="folha"
      acao={
        <DialogoDeColaborador
          pessoas={equipe}
          gatilho={
            <Button>
              <Plus aria-hidden /> Novo colaborador
            </Button>
          }
        />
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={mesVizinho(-1)} aria-label="Mês anterior">
            <ChevronLeft aria-hidden />
          </Link>
        </Button>
        <span className="font-semibold">{nomeDoMes(mes)}</span>
        <Button asChild variant="outline" size="sm">
          <Link href={mesVizinho(1)} aria-label="Próximo mês">
            <ChevronRight aria-hidden />
          </Link>
        </Button>
        {faltaLancar.length > 0 ? (
          <Confirmacao
            titulo={`Lançar a folha de ${nomeDoMes(mes)}?`}
            descricao={`${faltaLancar.length} a lançar, somando ${formatarValor(faltaLancar.reduce((t, c) => t + c.salario, 0))}. Entram como despesa a pagar.`}
            rotuloConfirmar="Lançar"
            acao={gerarFolha}
            campos={{ mes }}
          >
            <Button size="sm" className="ml-auto">Lançar a folha</Button>
          </Confirmacao>
        ) : null}
      </div>

      {semSalario.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Remunerados sem salário cadastrado</CardTitle>
          </CardHeader>
          <Lista className="border-t border-line">
            {semSalario.map((p) => (
              <Linha key={p.id}>
                <LinhaTexto principal={p.nome} />
                <DialogoDeColaborador
                  sugestao={p}
                  pessoas={equipe}
                  gatilho={<Button variant="outline" size="sm" className="ml-auto">Informar salário</Button>}
                />
              </Linha>
            ))}
          </Lista>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Colaboradores</CardTitle>
          {total ? <span className="font-semibold tabular-nums">{formatarValor(total)} no mês</span> : null}
        </CardHeader>
        {lista.length === 0 ? (
          <EstadoVazio icone={Users} titulo="Ninguém na folha" />
        ) : (
          <Lista className="border-t border-line">
            {lista.map((c) => {
              const l = doMes.get(c.id);
              const situacao = l
                ? l.pago_em
                  ? `pago em ${dataCurta(l.pago_em)}`
                  : `a pagar em ${dataCurta(l.vencimento)}`
                : !c.ativo
                  ? "fora da folha"
                  : voluntario(c)
                    ? "marcado como voluntário, não entra"
                    : `não lançado, paga dia ${c.dia_pagamento}`;
              return (
                <Linha key={c.id}>
                  <LinhaTexto principal={c.nome} secundario={[c.funcao, situacao].filter(Boolean).join(" · ")} />
                  <span className="ml-auto tabular-nums">{formatarValor(l?.valor ?? c.salario)}</span>
                  <DialogoDeColaborador colaborador={c} pessoas={equipe} gatilho={<Button variant="ghost" size="sm">Editar</Button>} />
                </Linha>
              );
            })}
          </Lista>
        )}
      </Card>
      {doMes.size > 0 ? (
        <p className="text-sm text-ink-muted">
          O pagamento é marcado em{" "}
          <Link href={`/financeiro/lancamentos?mes=${mes}`} className="font-semibold text-brand-ink underline">
            Lançamentos
          </Link>
          .
        </p>
      ) : null}
    </PaginaDoFinanceiro>
  );
}

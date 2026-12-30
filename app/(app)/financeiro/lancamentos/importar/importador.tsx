"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { AvisoDoFormulario, estiloDeControle } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Linha, Lista } from "@/components/ui/lista";
import { Select } from "@/components/ui/select";
import { dataCurta, formatarValor } from "@/lib/financeiro";
import { TAMANHO_MAXIMO_DO_EXTRATO } from "@/lib/relatorio";

import type { Opcao } from "../../dialogos";
import { analisarExtrato, importarExtrato, type LinhaDoExtrato } from "./actions";

type Item = LinhaDoExtrato & { marcada: boolean; categoria: string; texto: string };

export function Importador({
  contas,
  categorias,
}: {
  contas: Opcao[];
  categorias: { receita: Opcao[]; despesa: Opcao[] };
}) {
  const router = useRouter();
  const [conta, setConta] = React.useState(contas.length === 1 ? contas[0].value : "");
  const [arquivo, setArquivo] = React.useState<File>();
  const [itens, setItens] = React.useState<Item[]>();
  const [erro, setErro] = React.useState<string>();
  const [ocupado, iniciar] = React.useTransition();

  const envio = (escolhido: File) => {
    const dados = new FormData();
    // as opções chegam como "conta:<id>"
    dados.set("conta_id", conta.replace("conta:", ""));
    dados.set("arquivo", escolhido);
    return dados;
  };

  function ler(evento: React.FormEvent) {
    evento.preventDefault();
    if (!conta) return setErro("Escolha a conta do extrato.");
    if (!arquivo) return setErro("Escolha o arquivo do extrato.");
    // acima disto a Vercel recusa a requisição antes de chegar à ação
    if (arquivo.size > TAMANHO_MAXIMO_DO_EXTRATO) return setErro("O arquivo precisa ter no máximo 4 MB.");
    setErro(undefined);
    iniciar(async () => {
      const r = await analisarExtrato(envio(arquivo));
      setErro(r.erro);
      setItens(
        r.linhas?.map((l) => ({
          ...l,
          // o que parece já estar lançado começa desmarcado
          marcada: l.situacao.tipo === "novo" || l.situacao.tipo === "baixa",
          categoria: l.categoriaSugerida,
          texto: l.descricao,
        })),
      );
    });
  }

  const marcadas = itens?.filter((i) => i.marcada) ?? [];

  function lancar() {
    const dados = envio(arquivo!);
    dados.set(
      "escolhas",
      JSON.stringify(marcadas.map((i) => ({ chave: i.chave, descricao: i.texto, categoria_id: i.categoria }))),
    );
    setErro(undefined);
    iniciar(async () => {
      const r = await importarExtrato(dados);
      if (r.erro) return setErro(r.erro);
      toast.success(r.total === 1 ? "1 movimentação lançada." : `${r.total} movimentações lançadas.`);
      const mes = marcadas.map((i) => i.data).sort().at(-1)!.slice(0, 7);
      router.push(`/financeiro/lancamentos?mes=${mes}`);
    });
  }

  const mudar = (chave: string, mudanca: Partial<Item>) =>
    setItens((atual) => atual?.map((i) => (i.chave === chave ? { ...i, ...mudanca } : i)));

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Lançar via extrato bancário</CardTitle>
        </CardHeader>
        <form onSubmit={ler} className="flex flex-col gap-3 border-t border-line p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="conta" className="text-sm font-semibold">
                Conta do extrato
              </label>
              <Select
                id="conta"
                value={conta}
                onValueChange={(v) => {
                  setConta(v);
                  setItens(undefined);
                }}
                opcoes={[{ value: "", label: "Escolha" }, ...contas]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="arquivo" className="text-sm font-semibold">
                Arquivo do banco (OFX ou CSV)
              </label>
              <input
                id="arquivo"
                type="file"
                accept=".ofx,.csv,.txt"
                className={`${estiloDeControle} py-2 text-sm`}
                onChange={(e) => {
                  setArquivo(e.target.files?.[0]);
                  setItens(undefined);
                  setErro(undefined);
                }}
              />
            </div>
          </div>
          {erro ? <AvisoDoFormulario tom="erro">{erro}</AvisoDoFormulario> : null}
          <Button type="submit" variant={itens ? "outline" : "primary"} className="w-fit" loading={ocupado && !itens}>
            Ler extrato
          </Button>
        </form>
      </Card>

      {itens ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {itens.length} no extrato, {marcadas.length} a lançar
            </CardTitle>
          </CardHeader>
          <Lista className="border-t border-line">
            {itens.map((i) => {
              const s = i.situacao;
              const nova = s.tipo === "novo" || s.tipo === "registrado";
              return (
                <Linha key={i.chave} className="flex-wrap py-3">
                  <Checkbox
                    aria-label={`Lançar ${i.descricao} de ${dataCurta(i.data)}`}
                    checked={i.marcada}
                    disabled={s.tipo === "importado"}
                    onCheckedChange={(v) => mudar(i.chave, { marcada: v === true })}
                  />
                  <span className="w-20 text-sm text-ink-muted tabular-nums">{dataCurta(i.data)}</span>
                  <input
                    aria-label="Descrição"
                    className={`${estiloDeControle} flex-1 basis-52`}
                    value={i.texto}
                    maxLength={160}
                    disabled={!i.marcada || !nova}
                    onChange={(e) => mudar(i.chave, { texto: e.target.value })}
                  />
                  <span className={`ml-auto w-32 text-right font-semibold tabular-nums ${i.valor > 0 ? "text-positive-strong" : ""}`}>
                    {i.valor > 0 ? "+" : "−"} {formatarValor(Math.abs(i.valor))}
                  </span>
                  <span className="basis-full sm:basis-56">
                    {nova ? (
                      <Select
                        aria-label="Categoria"
                        value={i.categoria}
                        disabled={!i.marcada}
                        onValueChange={(v) => mudar(i.chave, { categoria: v })}
                        opcoes={[{ value: "", label: "Categoria" }, ...categorias[i.valor > 0 ? "receita" : "despesa"]]}
                      />
                    ) : (
                      <Badge variant={s.tipo === "baixa" ? "positive" : "warning"} ponto>
                        {s.tipo === "baixa" ? "Dá baixa" : "Já lançado pelo extrato"}
                      </Badge>
                    )}
                  </span>
                  {s.tipo === "baixa" || s.tipo === "registrado" ? (
                    <span className="basis-full text-sm text-ink-muted">
                      {s.tipo === "baixa"
                        ? `Estava em aberto: “${s.descricao}”. Será marcado como pago, sem criar outro.`
                        : `Parece já estar no sistema: “${s.descricao}”. Marque só se for outra movimentação.`}
                    </span>
                  ) : null}
                </Linha>
              );
            })}
          </Lista>
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <Button onClick={lancar} loading={ocupado} disabled={marcadas.length === 0}>
              Lançar {marcadas.length}
            </Button>
            <span className="text-sm text-ink-muted">Entram como pagos ou recebidos na data do extrato.</span>
          </div>
        </Card>
      ) : null}
    </>
  );
}

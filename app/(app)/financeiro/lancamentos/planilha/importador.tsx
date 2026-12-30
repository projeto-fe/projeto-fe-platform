"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario, estiloDeControle } from "@/components/ui/campo";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { Select } from "@/components/ui/select";
import { dataCurta, formatarValor } from "@/lib/financeiro";
import { CAMPOS, type Colunas } from "@/lib/planilha";
import { TAMANHO_MAXIMO_DO_EXTRATO } from "@/lib/relatorio";

import type { Opcao } from "../../dialogos";
import { analisarPlanilha, importarPlanilha, type Analise } from "./actions";

const PREVIA = 30;

export function ImportadorDePlanilha({ contas }: { contas: Opcao[] }) {
  const router = useRouter();
  const [arquivo, setArquivo] = React.useState<File>();
  const [conta, setConta] = React.useState(contas.length === 1 ? contas[0].value : "");
  const [tipo, setTipo] = React.useState("despesa");
  const [quitado, setQuitado] = React.useState("sim");
  const [analise, setAnalise] = React.useState<Analise>();
  const [erro, setErro] = React.useState<string>();
  const [ocupado, iniciar] = React.useTransition();

  type Escolhas = { colunas: Colunas | null; tipo: string; quitado: string };

  const envio = (escolhido: File, e: Escolhas) => {
    const dados = new FormData();
    dados.set("arquivo", escolhido);
    dados.set(
      "escolhas",
      JSON.stringify({ colunas: e.colunas, tipo: e.tipo, quitado: e.quitado === "sim", conta_id: conta.replace("conta:", "") || null }),
    );
    return dados;
  };
  const atuais = (): Escolhas => ({ colunas: analise?.colunas ?? null, tipo, quitado });

  // cada mudança refaz a prévia, para a pessoa ver o que vai entrar
  function ler(escolhido: File, e: Escolhas) {
    // acima disto a Vercel recusa a requisição antes de chegar à ação
    if (escolhido.size > TAMANHO_MAXIMO_DO_EXTRATO) return setErro("O arquivo precisa ter no máximo 4 MB.");
    setErro(undefined);
    iniciar(async () => {
      const r = await analisarPlanilha(envio(escolhido, e));
      setAnalise(r);
      setErro(r.erro);
    });
  }

  const linhas = analise?.linhas ?? [];
  const novas = linhas.filter((l) => !l.jaImportada);
  const soma = (t: string) => novas.filter((l) => l.tipo === t).reduce((s, l) => s + l.valor, 0);
  const semColuna = (campo: keyof Colunas) => (analise?.colunas?.[campo] ?? -1) < 0;

  function importar() {
    setErro(undefined);
    iniciar(async () => {
      const r = await importarPlanilha(envio(arquivo!, atuais()));
      if (r.erro) return setErro(r.erro);
      toast.success(r.total === 1 ? "1 lançamento importado." : `${r.total} lançamentos importados.`);
      const mes = novas.map((l) => l.data).sort().at(-1)!.slice(0, 7);
      router.push(`/financeiro/lancamentos?mes=${mes}`);
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Importar planilha de outro sistema</CardTitle>
        </CardHeader>
        <CardBody className="flex flex-col gap-3">
          <p className="text-sm text-ink-muted">
            Arquivo CSV com o nome das colunas na primeira linha, com pelo menos data, descrição e valor.
          </p>
          <input
            aria-label="Planilha em CSV"
            type="file"
            accept=".csv,.txt"
            className={`${estiloDeControle} py-2 text-sm`}
            onChange={(e) => {
              const escolhido = e.target.files?.[0];
              setArquivo(escolhido);
              setAnalise(undefined);
              setErro(undefined);
              if (escolhido) ler(escolhido, { colunas: null, tipo, quitado });
            }}
          />
          {erro ? <AvisoDoFormulario tom="erro">{erro}</AvisoDoFormulario> : null}
          {ocupado && !analise ? <p role="status" className="text-sm text-ink-muted">Lendo…</p> : null}
        </CardBody>
      </Card>

      {arquivo && analise?.titulos && analise.colunas ? (
        <Card>
          <CardHeader>
            <CardTitle>Qual coluna é o quê</CardTitle>
          </CardHeader>
          <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CAMPOS.map((c) => (
              <Escolha
                key={c.campo}
                id={`coluna-${c.campo}`}
                rotulo={c.rotulo}
                valor={String(analise.colunas![c.campo])}
                opcoes={[
                  { value: "-1", label: c.obrigatorio ? "Escolha" : "Não tem" },
                  ...analise.titulos!.map((t, i) => ({ value: String(i), label: t || `Coluna ${i + 1}` })),
                ]}
                aoMudar={(v) => ler(arquivo, { ...atuais(), colunas: { ...analise.colunas!, [c.campo]: Number(v) } })}
              />
            ))}
            {semColuna("tipo") ? (
              <Escolha
                id="padrao-tipo"
                rotulo="Valores sem sinal de menos são"
                valor={tipo}
                opcoes={[
                  { value: "despesa", label: "Despesas" },
                  { value: "receita", label: "Receitas" },
                ]}
                aoMudar={(v) => {
                  setTipo(v);
                  ler(arquivo, { ...atuais(), tipo: v });
                }}
              />
            ) : null}
            {semColuna("pagoEm") && semColuna("situacao") ? (
              <Escolha
                id="padrao-quitado"
                rotulo="As linhas entram como"
                valor={quitado}
                opcoes={[
                  { value: "sim", label: "Já pagas ou recebidas" },
                  { value: "nao", label: "Em aberto" },
                ]}
                aoMudar={(v) => {
                  setQuitado(v);
                  ler(arquivo, { ...atuais(), quitado: v });
                }}
              />
            ) : null}
            <Escolha
              id="conta"
              rotulo="Conta das linhas pagas"
              valor={conta}
              opcoes={[{ value: "", label: "Escolha" }, ...contas]}
              aoMudar={setConta}
            />
          </CardBody>
        </Card>
      ) : null}

      {analise?.linhas ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {novas.length} a importar: {formatarValor(soma("receita"))} de receitas e {formatarValor(soma("despesa"))} de despesas
            </CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-2 text-sm text-ink-muted">
            {linhas.length - novas.length > 0 ? <p>{linhas.length - novas.length} já foram importadas antes e ficam de fora.</p> : null}
            {analise.recusadas?.length ? (
              <p>
                {analise.recusadas.length} não dá para ler:{" "}
                {analise.recusadas.slice(0, 10).map((r) => `linha ${r.numero} (${r.motivo})`).join(", ")}
                {analise.recusadas.length > 10 ? "…" : "."}
              </p>
            ) : null}
            <p>O que foi digitado à mão no portal não é reconhecido: confira para não lançar duas vezes.</p>
          </CardBody>
          <Lista className="border-t border-line">
            {novas.slice(0, PREVIA).map((l) => (
              <Linha key={l.chave} className="flex-wrap py-3">
                <LinhaTexto
                  className="basis-52"
                  principal={l.descricao}
                  secundario={[dataCurta(l.data), l.categoria, l.parceiro, l.pagoEm ? (l.tipo === "receita" ? "recebido" : "pago") : "em aberto"]
                    .filter(Boolean)
                    .join(" · ")}
                />
                <span className={`font-semibold tabular-nums ${l.tipo === "receita" ? "text-positive-strong" : ""}`}>
                  {l.tipo === "receita" ? "+" : "−"} {formatarValor(l.valor)}
                </span>
              </Linha>
            ))}
          </Lista>
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <Button onClick={importar} loading={ocupado} disabled={novas.length === 0}>
              Importar {novas.length}
            </Button>
            {novas.length > PREVIA ? <span className="text-sm text-ink-muted">A lista mostra as primeiras {PREVIA}.</span> : null}
          </div>
        </Card>
      ) : null}
    </>
  );
}

function Escolha({
  id,
  rotulo,
  valor,
  opcoes,
  aoMudar,
}: {
  id: string;
  rotulo: string;
  valor: string;
  opcoes: Opcao[];
  aoMudar: (valor: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {rotulo}
      </label>
      <Select id={id} value={valor} onValueChange={aoMudar} opcoes={opcoes} />
    </div>
  );
}

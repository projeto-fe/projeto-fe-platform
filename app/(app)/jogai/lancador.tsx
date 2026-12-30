"use client";

import { AlertCircle, Star } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario, CampoSelecao, CampoTexto, GradeDeCampos } from "@/components/ui/campo";
import { BotaoDeDitado } from "@/components/ui/campo-de-ditado";
import {
  Dialogo,
  DialogoAviso,
  DialogoCabecalho,
  DialogoConteudo,
  DialogoCorpo,
  DialogoDescricao,
  DialogoFechar,
  DialogoGatilho,
  DialogoRodape,
  DialogoTitulo,
  useAcaoEmDialogo,
} from "@/components/ui/dialogo";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { entenderLancamento, type SugestaoDeLancamento } from "@/lib/ditado";
import { cn } from "@/lib/utils";

import { lancarPonto, type EstadoDoLancamento } from "./actions";
import { EscolherCriancas } from "./escolher-criancas";

const inicial: EstadoDoLancamento = {};

type Fase = "ditando" | "revisando";

export type Motivo = { id: string; rotulo: string; valor: number };

type Bloco = { chave: number; criancaIds: string[]; motivoId: string };

const blocoVazio = (): Bloco => ({ chave: 0, criancaIds: [], motivoId: "" });

type Props = {
  criancas: { id: string; nome_completo: string; apelido?: string | null }[];
  motivos: Motivo[];
  atividades: { id: string; nome: string }[];
};

/**
 * Lançar ponto é a ação característica da tela, então mora no botão de marca
 * do cabeçalho e abre em diálogo. A tela embaixo continua mostrando ranking e
 * histórico, que é o que a equipe consulta entre um lançamento e outro.
 */
export function BotaoDeLancarPonto({ criancas, motivos, atividades }: Props) {
  const [aberto, setAberto] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const [blocos, setBlocos] = React.useState<Bloco[]>([blocoVazio()]);
  const [faltando, setFaltando] = React.useState(false);
  const [textoDitado, setTextoDitado] = React.useState("");
  const [fase, setFase] = React.useState<Fase>("ditando");
  const [sugestao, setSugestao] = React.useState<SugestaoDeLancamento | null>(null);

  const concluir = React.useCallback(() => {
    setAberto(false);
    formRef.current?.reset();
    setBlocos([blocoVazio()]);
    setFaltando(false);
    setTextoDitado("");
    setFase("ditando");
    setSugestao(null);
  }, []);

  function aoPararDeOuvir(textoFinal: string) {
    setTextoDitado(textoFinal);

    if (!textoFinal.trim()) {
      setSugestao(null);
      setBlocos([blocoVazio()]);
      setFase("revisando");
      return;
    }

    const resultado = entenderLancamento(textoFinal, { criancas, atividades, motivos });
    setSugestao(resultado);
    setBlocos(
      resultado.blocos.length > 0
        ? resultado.blocos.map((b, chave) => ({ ...b, chave, motivoId: b.motivoId ?? "" }))
        : [blocoVazio()],
    );
    setFase("revisando");
  }

  function inserirManualmente() {
    setSugestao(null);
    setBlocos([blocoVazio()]);
    setFase("revisando");
  }

  function ditarDeNovo() {
    setFase("ditando");
    setSugestao(null);
  }

  function mudarBloco(chave: number, mudanca: Partial<Bloco>) {
    setFaltando(false);
    setBlocos((atuais) => atuais.map((b) => (b.chave === chave ? { ...b, ...mudanca } : b)));
  }

  const { estado, enviar, enviando, limpar } = useAcaoEmDialogo(lancarPonto, inicial, concluir);
  const itens = blocos.flatMap((b) =>
    b.motivoId ? b.criancaIds.map((criancaId) => `${criancaId}:${b.motivoId}`) : [],
  );
  const completo = blocos.every((b) => b.criancaIds.length > 0 && b.motivoId);

  function aoEnviar(evento: React.FormEvent<HTMLFormElement>) {
    // Um bloco pela metade sumiria sem ninguém perceber.
    if (!completo) {
      evento.preventDefault();
      setFaltando(true);
      return;
    }
    enviar(evento);
  }

  const semCrianca = criancas.length === 0;
  const semMotivo = motivos.length === 0;
  const podeLancar = !semCrianca && !semMotivo;

  return (
    <Dialogo
      open={aberto}
      onOpenChange={(valor) => {
        setAberto(valor);
        if (!valor) limpar();
      }}
    >
      <DialogoGatilho asChild>
        <Button variant="brand">
          <Star aria-hidden />
          Lançar ponto
        </Button>
      </DialogoGatilho>

      <DialogoConteudo largura="lg">
        {podeLancar ? (
          <form ref={formRef} onSubmit={aoEnviar} className="flex min-h-0 flex-1 flex-col">
            <DialogoCabecalho>
              <DialogoTitulo>Lançar ponto</DialogoTitulo>
              <DialogoDescricao>
                O valor vem do catálogo, igual para todo mundo. O lançamento fica registrado em seu
                nome, com data e motivo.
              </DialogoDescricao>
            </DialogoCabecalho>

            <DialogoCorpo className="flex flex-col gap-5">
              {fase === "ditando" ? (
                <div className="flex flex-col items-center gap-3 rounded-md border border-line bg-surface-sunken p-5">
                  <BotaoDeDitado aoTranscrever={setTextoDitado} aoParar={aoPararDeOuvir} />
                  <Button type="button" variant="ghost" size="sm" onClick={inserirManualmente}>
                    Inserir manualmente
                  </Button>
                </div>
              ) : null}

              {fase === "revisando" ? (
                <>
                  {textoDitado ? (
                    <CampoTexto
                      id="texto_ditado"
                      rotulo="Você disse"
                      ajuda="Confira se o texto ficou certo. Ele não escolhe nada sozinho até você confirmar embaixo."
                      value={textoDitado}
                      onChange={(evento) => setTextoDitado(evento.target.value)}
                    />
                  ) : null}

                  {sugestao && sugestao.naoIdentificados.length > 0 ? (
                    <AvisoDoFormulario tom="atencao">
                      Não sei quem é: {sugestao.naoIdentificados.join(", ")}. Procure pelo nome e
                      marque.
                    </AvisoDoFormulario>
                  ) : null}

                  {sugestao && sugestao.deFora.length > 0 ? (
                    <AvisoDoFormulario tom="info">
                      Sem ponto, por só ter sofrido a ação ou recebido a ajuda:{" "}
                      {criancas
                        .filter((c) => sugestao.deFora.includes(c.id))
                        .map((c) => c.nome_completo)
                        .join(", ")}
                      .
                    </AvisoDoFormulario>
                  ) : null}

                  {blocos.map((bloco) => (
                    <div
                      key={bloco.chave}
                      className={cn(
                        "flex flex-col gap-4",
                        blocos.length > 1 && "rounded-md border border-line p-3.5",
                      )}
                    >
                      <EscolherCriancas
                        id={`criancas-${bloco.chave}`}
                        criancas={criancas}
                        escolhidas={bloco.criancaIds}
                        aoMudar={(criancaIds) => mudarBloco(bloco.chave, { criancaIds })}
                      />

                      <fieldset className="flex flex-col gap-2">
                        <legend className="mb-2 text-sm font-semibold text-ink">Motivo</legend>

                        <div className="grid gap-2 sm:grid-cols-2">
                          {motivos.map((motivo) => {
                            const escolhido = motivo.id === bloco.motivoId;
                            const positivo = motivo.valor > 0;

                            return (
                              <label
                                key={motivo.id}
                                className={cn(
                                  "flex cursor-pointer items-center gap-3 rounded-md border px-3.5 py-3 transition-colors duration-150 has-focus-visible:ring-3 has-focus-visible:ring-brand-soft",
                                  escolhido
                                    ? "border-brand bg-brand-soft"
                                    : "border-line bg-surface-raised hover:bg-surface-sunken",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={`motivo-${bloco.chave}`}
                                  checked={escolhido}
                                  onChange={() => mudarBloco(bloco.chave, { motivoId: motivo.id })}
                                  className="sr-only"
                                />
                                <span
                                  className={cn(
                                    "min-w-11 rounded-md px-2 py-1 text-center text-md font-semibold",
                                    positivo
                                      ? "bg-positive-soft text-positive-strong"
                                      : "bg-negative-soft text-negative-strong",
                                  )}
                                >
                                  {positivo ? "+" : ""}
                                  {motivo.valor}
                                </span>
                                <span className="text-sm font-semibold">{motivo.rotulo}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      {blocos.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="self-start"
                          onClick={() => setBlocos(blocos.filter((b) => b.chave !== bloco.chave))}
                        >
                          Remover este motivo
                        </Button>
                      ) : null}
                    </div>
                  ))}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() =>
                      setBlocos([
                        ...blocos,
                        { ...blocoVazio(), chave: Math.max(...blocos.map((b) => b.chave)) + 1 },
                      ])
                    }
                  >
                    Adicionar outro motivo
                  </Button>

                  {atividades.length > 0 ? (
                    <GradeDeCampos>
                      <CampoSelecao
                        id="atividade_id"
                        name="atividade_id"
                        rotulo="Durante qual atividade"
                        defaultValue={sugestao?.atividadeId ?? ""}
                        ajuda={
                          sugestao?.atividadeId ? "Identificado pelo que você disse." : undefined
                        }
                        opcoes={[
                          { value: "", label: "Não informar" },
                          ...atividades.map((a) => ({ value: a.id, label: a.nome })),
                        ]}
                      />
                    </GradeDeCampos>
                  ) : null}

                  {itens.map((item) => (
                    <input key={item} type="hidden" name="item" value={item} />
                  ))}

                  <Button type="button" variant="ghost" size="sm" className="self-start" onClick={ditarDeNovo}>
                    Ditar de novo
                  </Button>
                </>
              ) : null}
            </DialogoCorpo>

            {faltando ? (
              <DialogoAviso>
                <AvisoDoFormulario tom="erro" icone={<AlertCircle />}>
                  Escolha ao menos uma criança e o motivo.
                </AvisoDoFormulario>
              </DialogoAviso>
            ) : null}

            {estado.erro ? (
              <DialogoAviso>
                <AvisoDoFormulario tom="erro" icone={<AlertCircle />}>
                  {estado.erro}
                </AvisoDoFormulario>
              </DialogoAviso>
            ) : null}

            {estado.duplicado ? (
              <DialogoAviso>
                <AvisoDoFormulario tom="atencao" icone={<AlertCircle />}>
                  {estado.duplicado.avisos.map((aviso) => (
                    <span key={aviso} className="block">
                      {aviso}
                    </span>
                  ))}
                  <span className="block">Se aconteceu de novo, lance mesmo assim.</span>
                </AvisoDoFormulario>
                {estado.duplicado.ids.map((id) => (
                  <input key={id} type="hidden" name="duplicado_visto" value={id} />
                ))}
              </DialogoAviso>
            ) : null}

            <DialogoRodape>
              <DialogoFechar asChild>
                <Button type="button" variant="outline">
                  Cancelar
                </Button>
              </DialogoFechar>
              <Button type="submit" variant="brand" loading={enviando}>
                {estado.duplicado
                  ? "Lançar mesmo assim"
                  : itens.length > 1
                    ? `Lançar ${itens.length} pontos`
                    : "Lançar ponto"}
              </Button>
            </DialogoRodape>
          </form>
        ) : (
          <>
            <DialogoCabecalho>
              <DialogoTitulo>Lançar ponto</DialogoTitulo>
              <DialogoDescricao>Falta uma coisa antes do primeiro lançamento.</DialogoDescricao>
            </DialogoCabecalho>

            <DialogoCorpo>
              {semCrianca ? (
                <EstadoVazio
                  compacto
                  icone={Star}
                  titulo="Ainda não há crianças para pontuar"
                  descricao="Cadastre a primeira criança e os motivos do catálogo aparecem aqui prontos para lançar."
                  acao={
                    <Button asChild>
                      <Link href="/criancas/nova">Cadastrar criança</Link>
                    </Button>
                  }
                />
              ) : (
                <EstadoVazio
                  compacto
                  icone={Star}
                  titulo="Nenhum motivo no catálogo"
                  descricao="Os motivos de pontuação são cadastrados no banco. Fale com a administração para ativar o catálogo."
                />
              )}
            </DialogoCorpo>
          </>
        )}
      </DialogoConteudo>
    </Dialogo>
  );
}

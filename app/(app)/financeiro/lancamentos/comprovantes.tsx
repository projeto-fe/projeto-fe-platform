"use client";

import { Paperclip, Trash2, Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Confirmacao } from "@/components/ui/confirmacao";
import {
  Dialogo,
  DialogoCabecalho,
  DialogoConteudo,
  DialogoCorpo,
  DialogoGatilho,
  DialogoTitulo,
} from "@/components/ui/dialogo";
import { ACEITOS_NO_COMPROVANTE, TAMANHO_MAXIMO_DO_COMPROVANTE } from "@/lib/comprovante";

import { anexarComprovante, excluirComprovante } from "./comprovantes-actions";

export type Comprovante = { id: string; nome_arquivo: string };

export function Comprovantes({
  lancamentoId,
  descricao,
  arquivos,
}: {
  lancamentoId: string;
  descricao: string;
  arquivos: Comprovante[];
}) {
  const campo = React.useRef<HTMLInputElement>(null);
  const [enviando, iniciar] = React.useTransition();

  function aoEscolher(evento: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    evento.target.value = "";
    if (!arquivo) return;
    // acima disto a Vercel recusa a requisição antes de chegar à ação
    if (arquivo.size > TAMANHO_MAXIMO_DO_COMPROVANTE) {
      toast.error("O arquivo precisa ter no máximo 4 MB.");
      return;
    }

    const dados = new FormData();
    dados.set("lancamento_id", lancamentoId);
    dados.set("arquivo", arquivo);

    iniciar(async () => {
      const resultado = await anexarComprovante(dados);
      if (resultado.erro) toast.error(resultado.erro);
      else toast.success("Comprovante anexado.");
    });
  }

  return (
    <Dialogo>
      <DialogoGatilho asChild>
        <Button
          variant="ghost"
          size={arquivos.length ? "sm" : "icon"}
          aria-label={arquivos.length ? `Comprovantes: ${arquivos.length}` : "Anexar comprovante"}
        >
          <Paperclip aria-hidden />
          {arquivos.length || null}
        </Button>
      </DialogoGatilho>
      <DialogoConteudo>
        <DialogoCabecalho>
          <DialogoTitulo>Comprovantes de {descricao}</DialogoTitulo>
        </DialogoCabecalho>
        <DialogoCorpo className="flex flex-col gap-3">
          {arquivos.length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhum arquivo anexado. PDF ou foto, até 4 MB.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {arquivos.map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-sm">
                  <a
                    href={`/financeiro/lancamentos/comprovante/${a.id}`}
                    className="min-w-0 truncate font-semibold text-brand-ink underline"
                  >
                    {a.nome_arquivo}
                  </a>
                  <Confirmacao
                    titulo="Excluir este comprovante?"
                    descricao="Ele sai do lançamento e não vai mais poder ser baixado por aqui."
                    rotuloConfirmar="Excluir"
                    perigoso
                    acao={excluirComprovante}
                    campos={{ id: a.id }}
                    mensagemDeSucesso="Comprovante excluído."
                  >
                    <Button variant="ghost" size="icon" className="ml-auto" aria-label={`Excluir ${a.nome_arquivo}`}>
                      <Trash2 aria-hidden />
                    </Button>
                  </Confirmacao>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={campo}
            type="file"
            accept={ACEITOS_NO_COMPROVANTE}
            onChange={aoEscolher}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
          />
          <Button type="button" variant="outline" loading={enviando} onClick={() => campo.current?.click()}>
            <Upload aria-hidden /> Anexar arquivo
          </Button>
        </DialogoCorpo>
      </DialogoConteudo>
    </Dialogo>
  );
}

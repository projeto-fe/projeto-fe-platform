"use client";

import { Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ACEITOS_NO_EXTRATO, TAMANHO_MAXIMO_DO_EXTRATO } from "@/lib/relatorio";

import { enviarExtrato } from "./actions";

export function EnviarExtrato({ contaId, conta, mes }: { contaId: string; conta: string; mes: string }) {
  const campo = React.useRef<HTMLInputElement>(null);
  const [enviando, iniciar] = React.useTransition();

  function aoEscolher(evento: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    evento.target.value = "";
    if (!arquivo) return;
    // acima disto a Vercel recusa a requisição antes de chegar à ação
    if (arquivo.size > TAMANHO_MAXIMO_DO_EXTRATO) {
      toast.error("O arquivo precisa ter no máximo 4 MB.");
      return;
    }

    const dados = new FormData();
    dados.set("conta_id", contaId);
    dados.set("mes", mes);
    dados.set("arquivo", arquivo);

    iniciar(async () => {
      const resultado = await enviarExtrato(dados);
      if (resultado.erro) toast.error(resultado.erro);
      else toast.success("Extrato enviado.");
    });
  }

  return (
    <>
      <input
        ref={campo}
        type="file"
        accept={ACEITOS_NO_EXTRATO}
        onChange={aoEscolher}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        loading={enviando}
        onClick={() => campo.current?.click()}
        aria-label={`Enviar extrato de ${conta}`}
      >
        <Upload aria-hidden /> Enviar extrato
      </Button>
    </>
  );
}

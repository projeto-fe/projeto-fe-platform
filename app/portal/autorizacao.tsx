"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Campo, GradeDeCampos } from "@/components/ui/campo";
import { ACEITOS_NO_COMPROVANTE } from "@/lib/comprovante";

import { enviarAutorizacao } from "./actions";

export function EnvioDeAutorizacao({ criancaId, nome }: { criancaId: string; nome: string }) {
  const [estado, acao, enviando] = useActionState(enviarAutorizacao, {});

  return (
    <form action={acao} className="flex flex-col gap-3">
      <input type="hidden" name="crianca" value={criancaId} />
      <p className="text-sm text-ink-muted">
        Para autorizar, envie uma foto ou PDF do termo de uso de imagem assinado. A coordenação confere antes de valer.
      </p>
      <GradeDeCampos>
        <Campo
          id={`nome-${criancaId}`}
          name="responsavel"
          rotulo="Nome de quem assinou"
          obrigatorio
          minLength={3}
          maxLength={120}
          defaultValue={nome}
        />
        <Campo
          id={`termo-${criancaId}`}
          name="arquivo"
          type="file"
          accept={ACEITOS_NO_COMPROVANTE}
          rotulo="Termo assinado (até 4 MB)"
          obrigatorio
        />
      </GradeDeCampos>
      {estado.erro ? (
        <p role="alert" className="text-sm text-negative-strong">
          {estado.erro}
        </p>
      ) : null}
      <Button type="submit" size="sm" disabled={enviando} className="self-start">
        {enviando ? "Enviando..." : "Enviar para a coordenação"}
      </Button>
    </form>
  );
}

"use client";

import { AlertCircle } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario } from "@/components/ui/campo";
import {
  Dialogo,
  DialogoAviso,
  DialogoCabecalho,
  DialogoConteudo,
  DialogoCorpo,
  DialogoFechar,
  DialogoGatilho,
  DialogoRodape,
  DialogoTitulo,
  useAcaoEmDialogo,
  type EstadoDeFormulario,
} from "@/components/ui/dialogo";

type Acao = (anterior: EstadoDeFormulario, dados: FormData) => Promise<EstadoDeFormulario>;

/** Gatilho, título, campos e rodapé: o que todo diálogo de cadastro curto repete. */
export function DialogoDeFormulario({
  gatilho,
  titulo,
  acao,
  rotulo = "Salvar",
  aberto: controlado,
  aoMudar,
  children,
}: {
  /** Ausente quando quem abre é outra coisa, como um item de menu. */
  gatilho?: React.ReactNode;
  titulo: string;
  acao: Acao;
  rotulo?: string;
  aberto?: boolean;
  aoMudar?: (aberto: boolean) => void;
  children: React.ReactNode;
}) {
  const [interno, setInterno] = React.useState(false);
  const aberto = controlado ?? interno;
  const setAberto = aoMudar ?? setInterno;

  return (
    <Dialogo open={aberto} onOpenChange={setAberto}>
      {gatilho ? <DialogoGatilho asChild>{gatilho}</DialogoGatilho> : null}
      <DialogoConteudo largura="lg">
        <Formulario titulo={titulo} acao={acao} rotulo={rotulo} aoConcluir={() => setAberto(false)}>
          {children}
        </Formulario>
      </DialogoConteudo>
    </Dialogo>
  );
}

// separado para o erro sumir junto quando o diálogo fecha
function Formulario({
  titulo,
  acao,
  rotulo,
  aoConcluir,
  children,
}: {
  titulo: string;
  acao: Acao;
  rotulo: string;
  aoConcluir: () => void;
  children: React.ReactNode;
}) {
  const { estado, enviar, enviando } = useAcaoEmDialogo(acao, {}, aoConcluir);

  return (
    <form
      // o evento do React atravessa o portal: sem isto, o formulário em volta
      // (o cadastro da criança) seria enviado junto
      onSubmit={(evento) => {
        evento.stopPropagation();
        enviar(evento);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <DialogoCabecalho>
        <DialogoTitulo>{titulo}</DialogoTitulo>
      </DialogoCabecalho>
      <DialogoCorpo>{children}</DialogoCorpo>
      {estado.erro ? (
        <DialogoAviso>
          <AvisoDoFormulario tom="erro" icone={<AlertCircle />}>
            {estado.erro}
          </AvisoDoFormulario>
        </DialogoAviso>
      ) : null}
      <DialogoRodape>
        <DialogoFechar asChild>
          <Button type="button" variant="outline">
            Cancelar
          </Button>
        </DialogoFechar>
        <Button type="submit" loading={enviando}>
          {rotulo}
        </Button>
      </DialogoRodape>
    </form>
  );
}

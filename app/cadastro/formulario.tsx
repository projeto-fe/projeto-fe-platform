"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario, Campo } from "@/components/ui/campo";

import { pedirCadastro, type EstadoDoPedidoDeCadastro } from "./actions";

const inicial: EstadoDoPedidoDeCadastro = {};

const CAMPOS = [
  { id: "nome_completo", rotulo: "Seu nome completo", type: "text", autoComplete: "name" },
  { id: "data_nascimento", rotulo: "Data de nascimento", type: "date", autoComplete: "bday" },
  { id: "email", rotulo: "Seu e-mail", type: "email", autoComplete: "email" },
  { id: "responsavel_nome", rotulo: "Nome do responsável", type: "text", autoComplete: "off" },
  { id: "responsavel_telefone", rotulo: "Telefone do responsável", type: "tel", autoComplete: "off" },
] as const;

export function FormularioDeCadastro() {
  const [estado, acao, enviando] = useActionState(pedirCadastro, inicial);
  // Controlado para o que foi digitado não se perder quando vem um erro.
  const [valores, setValores] = useState<Record<string, string>>({});

  if (estado.enviado) {
    return (
      <AvisoDoFormulario tom="sucesso" icone={<CheckCircle2 />}>
        Pedido enviado. Agora seu responsável precisa autorizar: a coordenação vai entrar em contato.
        Quando for aprovado, o link para criar sua senha chega no seu e-mail.
      </AvisoDoFormulario>
    );
  }

  return (
    <form action={acao} className="flex flex-col gap-4">
      {CAMPOS.map((campo) => (
        <Campo
          key={campo.id}
          {...campo}
          name={campo.id}
          obrigatorio
          value={valores[campo.id] ?? ""}
          onChange={(e) => setValores((atual) => ({ ...atual, [campo.id]: e.target.value }))}
        />
      ))}

      <input type="text" name="site" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />

      <p className="text-xs leading-relaxed text-ink-muted">
        Usamos estes dados só para analisar o cadastro e falar com seu responsável. Sem a autorização
        dele, nada é criado.
      </p>

      {estado.erro ? (
        <AvisoDoFormulario tom="erro" icone={<AlertCircle />}>
          {estado.erro}
        </AvisoDoFormulario>
      ) : null}

      <Button type="submit" size="lg" loading={enviando} className="w-full">
        {enviando ? "Enviando" : "Enviar pedido"}
      </Button>
    </form>
  );
}

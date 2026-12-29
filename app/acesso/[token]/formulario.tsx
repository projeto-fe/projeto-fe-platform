"use client";

import { AlertCircle } from "lucide-react";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario } from "@/components/ui/campo";
import { CampoDeSenha } from "@/components/ui/campo-de-senha";

import { criarAcessoDoPortal, type EstadoDoAcessoNovo } from "./actions";

const inicial: EstadoDoAcessoNovo = {};

export function FormularioDeAcesso({ token, email }: { token: string; email: string }) {
  const [estado, acao, enviando] = useActionState(criarAcessoDoPortal, inicial);

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="email" value={email} autoComplete="username" />

      <CampoDeSenha
        id="senha"
        name="senha"
        rotulo="Senha"
        autoComplete="new-password"
        required
        minLength={10}
        ajuda="Pelo menos 10 caracteres."
      />
      <CampoDeSenha
        id="confirmacao"
        name="confirmacao"
        rotulo="Repita a senha"
        autoComplete="new-password"
        required
        minLength={10}
      />

      {estado.erro ? (
        <AvisoDoFormulario tom="erro" icone={<AlertCircle />}>
          {estado.erro}
        </AvisoDoFormulario>
      ) : null}

      <Button type="submit" size="lg" loading={enviando} className="w-full">
        {enviando ? "Criando acesso" : "Criar acesso e entrar"}
      </Button>
    </form>
  );
}

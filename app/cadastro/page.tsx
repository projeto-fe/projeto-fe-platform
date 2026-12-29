import type { Metadata } from "next";
import Link from "next/link";

import { CabecalhoDeEntrada, MolduraDeEntrada } from "@/components/shell/moldura-de-entrada";

import { FormularioDeCadastro } from "./formulario";

export const metadata: Metadata = {
  title: "Quero me cadastrar",
  description: "Cadastro de adolescentes no Instituto Projeto Fé, com autorização do responsável.",
};

export default function Cadastro() {
  return (
    <MolduraDeEntrada
      titulo={
        <>
          Venha para o <span className="text-brand">Projeto Fé</span>.
        </>
      }
      frase="Para quem tem de 6 a 17 anos. Seu responsável autoriza e a coordenação aprova."
    >
      <CabecalhoDeEntrada
        titulo="Quero me cadastrar"
        descricao={
          <>
            Já tem acesso?{" "}
            <Link href="/login" className="font-semibold text-ink underline underline-offset-2">
              Entrar
            </Link>
          </>
        }
      />
      <FormularioDeCadastro />
    </MolduraDeEntrada>
  );
}

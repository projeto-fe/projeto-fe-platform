import type { Metadata } from "next";
import Link from "next/link";

import { CabecalhoDeEntrada, MolduraDeEntrada } from "@/components/shell/moldura-de-entrada";
import { Button } from "@/components/ui/button";
import { criarClienteAdministrativo } from "@/lib/supabase/server";
import { hashDoToken } from "@/lib/token";

import { FormularioDeAcesso } from "./formulario";

export const metadata: Metadata = {
  title: "Criar acesso",
  description: "Crie sua senha para acompanhar as atividades no Instituto Projeto Fé.",
  robots: { index: false },
};

export default async function CriarAcesso({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const { data: convite, error } = await criarClienteAdministrativo()
    .from("convites_portal")
    .select("email, expira_em, aceito_em")
    .eq("token_hash", hashDoToken(token))
    .maybeSingle();

  if (error) console.error("[acesso] consulta falhou:", error.message);

  const recado = error
    ? "O problema é do nosso lado, não do seu link. Tente de novo em alguns minutos."
    : !convite
      ? "Confira se o link veio completo no e-mail ou peça um novo à coordenação."
      : convite.aceito_em
        ? "Este link já criou um acesso. Se é seu, entre normalmente."
        : new Date(convite.expira_em) < new Date()
          ? "Este link venceu. Peça um novo à coordenação."
          : null;

  return (
    <MolduraDeEntrada
      titulo={
        <>
          Bem-vindo ao <span className="text-brand">Projeto Fé</span>.
        </>
      }
      frase="Falta só escolher sua senha para começar."
    >
      {recado || !convite ? (
        <>
          <CabecalhoDeEntrada titulo="Não deu para usar este link" descricao={recado} />
          <Button asChild variant="outline" size="lg">
            <Link href="/login">Ir para a tela de entrada</Link>
          </Button>
        </>
      ) : (
        <>
          <CabecalhoDeEntrada
            titulo="Criar sua senha"
            descricao={
              <>
                Acesso para <span className="font-semibold text-ink">{convite.email}</span>.
              </>
            }
          />
          <FormularioDeAcesso token={token} email={convite.email} />
        </>
      )}
    </MolduraDeEntrada>
  );
}

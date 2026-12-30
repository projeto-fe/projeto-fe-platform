import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Abas } from "@/components/ui/abas";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { AbaEquipe } from "./aba-equipe";
import { AbaFamilias } from "./aba-familias";
import { ConvidarDialogo } from "./convite";

export const metadata: Metadata = {
  title: "Pessoas e acessos",
  description: "Quem entra no portal: a equipe e, de fora dela, as famílias.",
};

export default async function Pessoas({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const eu = await exigirPessoaLogada();
  if (!eu.isAdmin && !eu.coordenaAlgumaArea) notFound();

  // A aba da equipe é só do administrador; a coordenação cai direto nas famílias.
  const { aba } = await searchParams;
  const atual = eu.isAdmin && aba !== "familias" ? "equipe" : "familias";

  const supabase = await criarClienteDoServidor();
  const [areas, pedidos, envios] = await Promise.all([
    atual === "equipe"
      ? supabase.from("areas").select("id, nome").eq("ativo", true).eq("tipo", "area").order("nome")
      : null,
    supabase.from("pedidos_de_cadastro").select("id", { count: "exact", head: true }).eq("status", "pendente"),
    supabase.from("envios_de_autorizacao").select("id", { count: "exact", head: true }).eq("status", "pendente"),
  ]);
  const pendencias = (pedidos.count ?? 0) + (envios.count ?? 0);

  const abas = [
    ...(eu.isAdmin ? [{ id: "equipe", rotulo: "Equipe", href: "/pessoas" }] : []),
    { id: "familias", rotulo: "Famílias", href: "/pessoas?aba=familias", total: pendencias || undefined },
  ];

  return (
    <>
      <CabecalhoDaPagina
        titulo="Pessoas e acessos"
        descricao="Quem entra no portal. Ninguém cria acesso sozinho: só por convite ou aprovação."
        acao={atual === "equipe" ? <ConvidarDialogo areas={areas?.data ?? []} /> : undefined}
      />

      <CorpoDaPagina>
        <Abas rotulo="Quem tem acesso" abas={abas} atual={atual} />
        {atual === "equipe" ? <AbaEquipe euId={eu.id} areas={areas?.data ?? []} /> : <AbaFamilias />}
      </CorpoDaPagina>
    </>
  );
}

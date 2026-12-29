import type { Metadata } from "next";
import { Camera } from "lucide-react";
import Link from "next/link";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Abas } from "@/components/ui/abas";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { SITUACOES_DE_IMAGEM, type SituacaoDeImagem } from "@/lib/imagem";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Uso de imagem",
  description: "Quem pode ser fotografado e o que falta assinar.",
};

export default async function Autorizacoes({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  await exigirPessoaLogada();
  const { ver } = await searchParams;
  const supabase = await criarClienteDoServidor();

  const [criancas, situacoes] = await Promise.all([
    supabase.from("criancas").select("id, nome_completo").eq("ativo", true).order("nome_completo"),
    supabase.rpc("situacoes_de_imagem"),
  ]);

  const situacaoDe = new Map(
    ((situacoes.data ?? []) as { crianca_id: string; situacao: SituacaoDeImagem }[]).map((s) => [
      s.crianca_id,
      s.situacao,
    ]),
  );
  const todas = (criancas.data ?? []).map((c) => ({
    ...c,
    situacao: situacaoDe.get(c.id) ?? ("sem_registro" as const),
  }));
  const autorizadas = todas.filter((c) => c.situacao === "autorizada");
  const pendentes = todas.filter((c) => c.situacao !== "autorizada");

  const atual = ver === "pendentes" || ver === "autorizadas" ? ver : "todas";
  const linhas = atual === "pendentes" ? pendentes : atual === "autorizadas" ? autorizadas : todas;

  return (
    <>
      <CabecalhoDaPagina
        titulo="Uso de imagem"
        descricao="Só fotografe quem está como Autorizado."
      />
      <CorpoDaPagina>
        <Abas
          rotulo="Filtrar por situação"
          atual={atual}
          abas={[
            { id: "todas", rotulo: "Todas", href: "/autorizacoes", total: todas.length },
            { id: "pendentes", rotulo: "Sem autorização", href: "/autorizacoes?ver=pendentes", total: pendentes.length },
            { id: "autorizadas", rotulo: "Autorizadas", href: "/autorizacoes?ver=autorizadas", total: autorizadas.length },
          ]}
        />
        <Card>
          {criancas.error || situacoes.error ? (
            <EstadoVazio
              icone={Camera}
              titulo="Não foi possível carregar"
              descricao="Na dúvida, não fotografe. Tente de novo em instantes."
            />
          ) : linhas.length === 0 ? (
            <EstadoVazio icone={Camera} titulo="Ninguém aqui" descricao="Nenhum cadastro nesta situação." />
          ) : (
            <ul className="divide-y divide-line">
              {linhas.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/autorizacoes/${c.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 outline-none transition-colors hover:bg-brand-soft focus-visible:bg-brand-soft"
                  >
                    <span className="font-semibold">{c.nome_completo}</span>
                    <Badge variant={SITUACOES_DE_IMAGEM[c.situacao].tom} ponto>
                      {SITUACOES_DE_IMAGEM[c.situacao].rotulo}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </CorpoDaPagina>
    </>
  );
}

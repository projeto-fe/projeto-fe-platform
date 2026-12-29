import type { Metadata } from "next";
import Link from "next/link";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Button } from "@/components/ui/button";
import { PainelDeFrequencia } from "@/components/calendario/painel-de-frequencia";
import { carregarFrequenciaDaCrianca } from "@/lib/calendario-dados";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { dadosDaCrianca } from "../dados";
import { FormularioDaCrianca } from "../formulario";

/**
 * O nome da criança vira o nome da aba. Com três cadastros abertos lado a
 * lado, "Editar criança" três vezes não ajuda ninguém.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = await criarClienteDoServidor();
  const { data } = await supabase
    .from("criancas")
    .select("nome_completo")
    .eq("id", id)
    .maybeSingle();

  return {
    title: data?.nome_completo ?? "Cadastro da criança",
    description: "Cadastro, atividades e dados de contato da criança.",
  };
}

export default async function EditarCrianca({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ valores, atividades, podeVerSensiveis }, frequencia] = await Promise.all([
    dadosDaCrianca(id),
    carregarFrequenciaDaCrianca(id),
  ]);

  return (
    <>
      <CabecalhoDaPagina
        titulo={valores.nome_completo ?? "Cadastro da criança"}
        voltar={{ href: "/criancas", rotulo: "Crianças" }}
        descricao={`${valores.matricula ? `Matrícula ${valores.matricula} · ` : ""}${
          podeVerSensiveis
            ? "Todos os dados ficam restritos à equipe."
            : "Cadastro básico; endereço e contato ficam com a coordenação."
        }`}
      />
      <CorpoDaPagina>
        <FormularioDaCrianca
          valores={valores}
          atividades={atividades}
          podeVerSensiveis={podeVerSensiveis}
        />
        <Button asChild variant="outline" className="w-fit">
          <Link href={`/autorizacoes/${id}`}>Autorização de uso de imagem</Link>
        </Button>
        <PainelDeFrequencia frequencia={frequencia} />
      </CorpoDaPagina>
    </>
  );
}

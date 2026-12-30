import type { Metadata } from "next";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { PainelDeFrequencia } from "@/components/calendario/painel-de-frequencia";
import { carregarFrequenciaDaCrianca } from "@/lib/calendario-dados";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { dadosDaCrianca } from "../dados";
import { EnvioParaConferir } from "../envio-de-autorizacao";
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
  const supabase = await criarClienteDoServidor();
  const [{ valores, atividades, podeVerSensiveis }, frequencia, envio] = await Promise.all([
    dadosDaCrianca(id),
    carregarFrequenciaDaCrianca(id),
    // quem não é da coordenação não recebe linha nenhuma
    supabase
      .from("envios_de_autorizacao")
      .select("id, responsavel_nome, arquivo, enviado_em")
      .eq("crianca_id", id)
      .eq("status", "pendente")
      .maybeSingle(),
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
        {envio.data ? <EnvioParaConferir envio={envio.data} /> : null}
        <FormularioDaCrianca
          valores={valores}
          atividades={atividades}
          podeVerSensiveis={podeVerSensiveis}
        />
        <PainelDeFrequencia frequencia={frequencia} />
      </CorpoDaPagina>
    </>
  );
}

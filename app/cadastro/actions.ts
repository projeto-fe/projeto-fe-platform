"use server";

import { createHmac } from "node:crypto";

import { headers } from "next/headers";

import { chaveDeServicoDoSupabase } from "@/lib/ambiente";
import { pedidoDeCadastro } from "@/lib/cadastro";
import { criarClienteAdministrativo } from "@/lib/supabase/server";

export type EstadoDoPedidoDeCadastro = { erro?: string; enviado?: boolean };

const POR_ORIGEM_POR_HORA = 5;
const PENDENTES_NO_MAXIMO = 300;
const TENTE_DEPOIS = "Recebemos muitos pedidos agora. Tente de novo mais tarde.";

/**
 * Formulário aberto. Não cria conta nenhuma: só registra um pedido, que a
 * coordenação decide depois de receber a autorização do responsável.
 */
export async function pedirCadastro(
  _anterior: EstadoDoPedidoDeCadastro,
  dados: FormData,
): Promise<EstadoDoPedidoDeCadastro> {
  // Campo escondido que só robô preenche.
  if (dados.get("site")) return { enviado: true };

  const analise = pedidoDeCadastro.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) {
    return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  }

  const cabecalhos = await headers();
  const origem = cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconhecida";
  const origemHash = createHmac("sha256", chaveDeServicoDoSupabase()).update(origem).digest("hex");

  const admin = criarClienteAdministrativo();
  const umaHoraAtras = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const [daOrigem, pendentes] = await Promise.all([
    admin
      .from("pedidos_de_cadastro")
      .select("id", { count: "exact", head: true })
      .eq("origem_hash", origemHash)
      .gte("criado_em", umaHoraAtras),
    admin
      .from("pedidos_de_cadastro")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendente"),
  ]);

  // Sem conseguir contar, não aceita.
  if (daOrigem.error || pendentes.error) {
    return { erro: "Não foi possível enviar agora. Tente de novo em alguns minutos." };
  }
  if ((daOrigem.count ?? 0) >= POR_ORIGEM_POR_HORA || (pendentes.count ?? 0) >= PENDENTES_NO_MAXIMO) {
    return { erro: TENTE_DEPOIS };
  }

  const { error } = await admin.from("pedidos_de_cadastro").insert({
    ...analise.data,
    email: analise.data.email.toLowerCase(),
    origem_hash: origemHash,
  });

  // 23505: o mesmo pedido já está esperando. A resposta é a mesma, para o
  // formulário não servir de consulta sobre quem já se inscreveu.
  if (error && error.code !== "23505") {
    return { erro: "Não foi possível enviar agora. Tente de novo em alguns minutos." };
  }

  return { enviado: true };
}

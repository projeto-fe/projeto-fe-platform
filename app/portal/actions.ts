"use server";

import { revalidatePath } from "next/cache";

import { notificar } from "@/lib/push-dados";
import { exigirContaDoPortal } from "@/lib/sessao-do-portal";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export async function lerAviso(dados: FormData) {
  await exigirContaDoPortal();
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc("portal_ler_aviso", { p_aviso: String(dados.get("id")) });
  if (error) throw new Error("Não foi possível marcar o aviso.");
  revalidatePath("/portal");
}

async function mudarInscricao(funcao: "portal_pedir_inscricao" | "portal_desistir_da_inscricao", dados: FormData) {
  await exigirContaDoPortal();
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc(funcao, {
    p_crianca: String(dados.get("crianca")),
    p_atividade: String(dados.get("atividade")),
  });
  if (error) throw new Error("Não foi possível atualizar a inscrição.");
  revalidatePath("/portal");
}

export async function pedirInscricao(dados: FormData) {
  await mudarInscricao("portal_pedir_inscricao", dados);
  notificar("push_destinos_do_pedido", { p_atividade: String(dados.get("atividade")) });
}

export async function desistirDaInscricao(dados: FormData) {
  await mudarInscricao("portal_desistir_da_inscricao", dados);
}

"use server";

import { z } from "zod";

import { criarClienteDoServidor } from "@/lib/supabase/server";

const endereco = z.string().url().max(1000);

/** Vale para equipe e portal: quem pode é decidido pelo banco. */
export async function assinarPush(endpoint: string): Promise<{ erro?: string }> {
  const analise = endereco.safeParse(endpoint);
  if (!analise.success) return { erro: "Este navegador não é compatível." };
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc("push_assinar", { p_endpoint: analise.data });
  return error ? { erro: "Não foi possível ativar. Tente de novo mais tarde." } : {};
}

export async function desassinarPush(endpoint: string) {
  const analise = endereco.safeParse(endpoint);
  if (!analise.success) return;
  const supabase = await criarClienteDoServidor();
  await supabase.rpc("push_desassinar", { p_endpoint: analise.data });
}

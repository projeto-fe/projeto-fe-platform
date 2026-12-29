"use server";

import { revalidatePath } from "next/cache";

import { exigirContaDoPortal } from "@/lib/sessao-do-portal";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export async function lerAviso(dados: FormData) {
  await exigirContaDoPortal();
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc("portal_ler_aviso", { p_aviso: String(dados.get("id")) });
  if (error) throw new Error("Não foi possível marcar o aviso.");
  revalidatePath("/portal");
}

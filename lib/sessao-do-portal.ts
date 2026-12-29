import { redirect } from "next/navigation";
import { cache } from "react";

import { criarClienteDoServidor } from "@/lib/supabase/server";

/**
 * Guarda das telas de família e adolescente. Não serve para a equipe, assim
 * como `exigirPessoaLogada` não serve para quem é do portal.
 */
export const exigirContaDoPortal = cache(async function exigirContaDoPortal() {
  const supabase = await criarClienteDoServidor();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: conta } = await supabase
    .from("contas_portal")
    .select("id, tipo, nome, ativo")
    .eq("id", user.id)
    .maybeSingle();

  if (!conta || !conta.ativo) {
    const { data: perfil } = await supabase.from("perfis").select("id").eq("id", user.id).maybeSingle();
    if (perfil) redirect("/");

    await supabase.auth.signOut();
    redirect("/login?motivo=sem-acesso");
  }

  return conta as { id: string; tipo: "responsavel" | "adolescente"; nome: string; ativo: boolean };
});

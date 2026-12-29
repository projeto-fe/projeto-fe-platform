import { notFound } from "next/navigation";
import { cache } from "react";

import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

/**
 * Pergunta ao banco, numa consulta à parte: se o financeiro ainda não foi
 * aplicado lá, a resposta é "não", e o resto do portal segue de pé.
 */
export const podeVerFinanceiro = cache(async function podeVerFinanceiro() {
  const supabase = await criarClienteDoServidor();
  const { data } = await supabase.rpc("e_do_financeiro");
  return data === true;
});

export async function exigirFinanceiro() {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) notFound();
  return pessoa;
}

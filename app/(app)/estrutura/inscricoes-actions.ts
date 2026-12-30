"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { registrarAuditoria } from "@/lib/auditoria";
import { notificar } from "@/lib/push-dados";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import type { EstadoDaEstrutura } from "./actions";

const numeroOpcional = (maximo: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.coerce.number().int().min(0, "Use números inteiros.").max(maximo, "Número alto demais.").nullable(),
  );

const configuracao = z
  .object({
    atividade_id: z.string().uuid(),
    aberta: z.enum(["sim", "nao"]),
    vagas: numeroOpcional(10000).refine((v) => v !== 0, "Deixe em branco para não limitar as vagas."),
    idade_min: numeroOpcional(99),
    idade_max: numeroOpcional(99),
  })
  .refine((c) => c.idade_min === null || c.idade_max === null || c.idade_min <= c.idade_max, {
    message: "A idade mínima não pode passar da máxima.",
  });

/** Quem pode é decidido pelo banco: administração e coordenação da área. */
export async function salvarInscricao(
  _anterior: EstadoDaEstrutura,
  dados: FormData,
): Promise<EstadoDaEstrutura> {
  const pessoa = await exigirPessoaLogada();
  const analise = configuracao.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };

  const { aberta, ...valores } = analise.data;
  const supabase = await criarClienteDoServidor();
  const { error } =
    aberta === "sim"
      ? await supabase.from("inscricao_aberta").upsert(valores)
      : await supabase.from("inscricao_aberta").delete().eq("atividade_id", valores.atividade_id);
  if (error) return { erro: "Não foi possível salvar." };

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: aberta === "sim" ? "abriu inscrições da atividade" : "fechou inscrições da atividade",
    entidade: "inscricao_aberta",
    entidadeId: valores.atividade_id,
  });
  revalidatePath("/estrutura", "layout");
  return { sucesso: "Inscrições atualizadas." };
}

export async function decidirInscricao(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  const pedido = String(dados.get("pedido"));
  const aprovar = dados.get("aprovar") === "sim";
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc("decidir_inscricao", { p_pedido: pedido, p_aprovar: aprovar });
  if (error) throw new Error(error.message);
  notificar("push_destinos_da_decisao", { p_pedido: pedido });
  await registrarAuditoria({
    atorId: pessoa.id,
    acao: aprovar ? "aprovou inscrição em atividade" : "recusou inscrição em atividade",
    entidade: "pedidos_de_inscricao",
    entidadeId: pedido,
  });
  revalidatePath("/estrutura", "layout");
}

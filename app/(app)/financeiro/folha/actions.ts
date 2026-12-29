"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { registrarAuditoria } from "@/lib/auditoria";
import { lerValor } from "@/lib/financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export type Estado = { erro?: string; sucesso?: string };

const SEM_ACESSO = "Você não tem acesso ao financeiro.";

async function entrar() {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return null;
  return { pessoa, supabase: await criarClienteDoServidor() };
}

const vazio = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

const colaborador = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").max(120),
  perfil_id: z.preprocess(vazio, z.string().uuid().nullable()),
  funcao: z.preprocess(vazio, z.string().max(80).nullable()),
  salario: z.preprocess(
    (v) => lerValor(String(v ?? "")),
    z.number({ error: "Escreva o salário assim: 1.234,56." }).int().positive("O salário precisa ser maior que zero."),
  ),
  dia_pagamento: z.coerce.number().int().min(1, "Dia de 1 a 28.").max(28, "Dia de 1 a 28."),
  ativo: z.enum(["sim", "nao"]).transform((v) => v === "sim"),
});

export async function salvarColaborador(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SEM_ACESSO };
  const analise = colaborador.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };

  const alvo = vazio(dados.get("id"));
  const { error } = alvo
    ? await quem.supabase.from("fin_colaboradores").update(analise.data).eq("id", alvo)
    : await quem.supabase.from("fin_colaboradores").insert(analise.data);
  if (error) {
    return { erro: error.code === "23505" ? "Essa pessoa já está na folha." : "Não foi possível salvar." };
  }
  await registrarAuditoria({
    atorId: quem.pessoa.id,
    acao: "salvou colaborador da folha",
    entidade: "fin_colaboradores",
    entidadeId: alvo ?? undefined,
    sensivel: true,
  });
  revalidatePath("/financeiro", "layout");
  return { sucesso: "Colaborador salvo." };
}

export async function gerarFolha(dados: FormData) {
  const quem = await entrar();
  if (!quem) throw new Error(SEM_ACESSO);
  const mes = String(dados.get("mes"));
  const { error } = await quem.supabase.rpc("fin_gerar_folha", { p_mes: `${mes}-01` });
  if (error) throw new Error(error.message);
  await registrarAuditoria({
    atorId: quem.pessoa.id,
    acao: "gerou a folha do mês",
    entidade: "fin_folha",
    detalhe: { mes },
    sensivel: true,
  });
  revalidatePath("/financeiro", "layout");
}

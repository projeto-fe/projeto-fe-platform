"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { registrarAuditoria } from "@/lib/auditoria";
import { criarClienteAdministrativo, criarClienteDoServidor } from "@/lib/supabase/server";
import { hashDoToken } from "@/lib/token";

export type EstadoDoAcessoNovo = { erro?: string };

const aceite = z
  .object({
    token: z.string().min(10),
    senha: z.string().min(10, "A senha precisa de pelo menos 10 caracteres."),
    confirmacao: z.string(),
  })
  .refine((v) => v.senha === v.confirmacao, {
    message: "As duas senhas precisam ser iguais.",
    path: ["confirmacao"],
  });

const FALHOU = "Não foi possível criar o acesso. Tente de novo.";

export async function criarAcessoDoPortal(
  _anterior: EstadoDoAcessoNovo,
  dados: FormData,
): Promise<EstadoDoAcessoNovo> {
  const analise = aceite.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) {
    return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  }

  const admin = criarClienteAdministrativo();
  const { data: convite } = await admin
    .from("convites_portal")
    .select("id, tipo, email, nome, expira_em, aceito_em, convite_portal_criancas(crianca_id)")
    .eq("token_hash", hashDoToken(analise.data.token))
    .maybeSingle();

  if (!convite) return { erro: "Link inválido." };
  if (convite.aceito_em) return { erro: "Este link já foi usado." };
  if (new Date(convite.expira_em) < new Date()) return { erro: "Este link venceu." };

  const { data: criado, error } = await admin.auth.admin.createUser({
    email: convite.email,
    password: analise.data.senha,
    email_confirm: true,
    // "conta: portal" impede o gatilho de criar um perfil de equipe.
    user_metadata: { nome: convite.nome, conta: "portal" },
  });

  if (error || !criado.user) {
    if (error?.message.toLowerCase().includes("already")) {
      return { erro: "Já existe conta com este e-mail. Entre pela tela de acesso." };
    }
    return { erro: FALHOU };
  }

  const conta = await admin.from("contas_portal").insert({
    id: criado.user.id,
    tipo: convite.tipo,
    nome: convite.nome,
    email: convite.email,
  });

  const vinculos = conta.error
    ? conta
    : await admin.from("conta_criancas").insert(
        convite.convite_portal_criancas.map((v: { crianca_id: string }) => ({
          conta_id: criado.user.id,
          crianca_id: v.crianca_id,
        })),
      );

  // Conta pela metade não fica: apaga e deixa o link valendo.
  if (vinculos.error) {
    await admin.auth.admin.deleteUser(criado.user.id);
    return { erro: FALHOU };
  }

  await admin
    .from("convites_portal")
    .update({ aceito_em: new Date().toISOString() })
    .eq("id", convite.id);

  // A auditoria referencia perfis, e esta conta não tem um.
  await registrarAuditoria({
    atorId: null,
    acao: "criou acesso do portal",
    entidade: "contas_portal",
    entidadeId: criado.user.id,
    detalhe: { tipo: convite.tipo },
    sensivel: true,
  });

  const supabase = await criarClienteDoServidor();
  await supabase.auth.signInWithPassword({ email: convite.email, password: analise.data.senha });

  redirect("/portal");
}

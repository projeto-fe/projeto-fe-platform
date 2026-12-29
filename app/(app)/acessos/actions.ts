"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { enderecoDoPortal } from "@/lib/ambiente";
import { enviarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { enviarAcessoDoPortalNoEmail } from "@/lib/email";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";
import { novoToken } from "@/lib/token";

export type EstadoDoAcesso = { erro?: string; sucesso?: string };

const DIAS_DE_VALIDADE = 7;
const SEM_PERMISSAO = "Apenas coordenação ou administração cuida dos acessos.";

async function exigirGestao() {
  const pessoa = await exigirPessoaLogada();
  return pessoa.isAdmin || pessoa.coordenaAlgumaArea ? pessoa : null;
}

/**
 * Dá acesso ao portal para um e-mail: liga direto se a conta já existe,
 * senão manda o link para criar a senha. O banco decide quem pode gravar.
 */
async function liberarAcesso(
  autorId: string,
  dados: { tipo: "responsavel" | "adolescente"; nome: string; email: string; criancas: string[] },
): Promise<EstadoDoAcesso> {
  const supabase = await criarClienteDoServidor();
  const email = dados.email.toLowerCase();

  const [{ data: daEquipe }, { data: conta }] = await Promise.all([
    supabase.from("perfis").select("id").ilike("email", email).maybeSingle(),
    supabase.from("contas_portal").select("id, tipo").eq("email", email).maybeSingle(),
  ]);

  if (daEquipe) return { erro: `${email} é de alguém da equipe. Use outro e-mail.` };

  if (conta) {
    if (conta.tipo !== "responsavel" || dados.tipo !== "responsavel") {
      return { erro: `Já existe acesso com ${email}.` };
    }
    for (const crianca_id of dados.criancas) {
      const { error } = await supabase.from("conta_criancas").insert({ conta_id: conta.id, crianca_id });
      // 23505: já estava ligado
      if (error && error.code !== "23505") return { erro: "Não foi possível ligar o cadastro." };
    }
    await registrarAuditoria({
      atorId: autorId,
      acao: "ligou cadastro a acesso do portal",
      entidade: "contas_portal",
      entidadeId: conta.id,
      sensivel: true,
    });
    return { sucesso: `${email} já tinha acesso: o cadastro foi ligado.` };
  }

  const { token, hash } = novoToken();
  const expiraEm = new Date();
  expiraEm.setDate(expiraEm.getDate() + DIAS_DE_VALIDADE);

  const { data: convite, error } = await supabase
    .from("convites_portal")
    .insert({
      tipo: dados.tipo,
      nome: dados.nome,
      email,
      token_hash: hash,
      expira_em: expiraEm.toISOString(),
      criado_por: autorId,
    })
    .select("id")
    .single();

  if (error || !convite) return { erro: "Não foi possível criar o convite." };

  const vinculos = await supabase
    .from("convite_portal_criancas")
    .insert(dados.criancas.map((crianca_id) => ({ convite_id: convite.id, crianca_id })));

  if (vinculos.error) {
    await supabase.from("convites_portal").delete().eq("id", convite.id);
    return { erro: "Não foi possível criar o convite." };
  }

  await registrarAuditoria({
    atorId: autorId,
    acao: "convidou para o portal",
    entidade: "convites_portal",
    entidadeId: convite.id,
    detalhe: { tipo: dados.tipo },
    sensivel: true,
  });

  const link = `${enderecoDoPortal()}/acesso/${token}`;
  const envio = await enviarAcessoDoPortalNoEmail({ para: email, link, expiraEm });

  // Sem e-mail, o link é passado à mão; é a única vez que ele aparece.
  return envio.enviado
    ? { sucesso: `Link de acesso enviado para ${email}.` }
    : { sucesso: `O e-mail não saiu (${envio.motivo}). Passe este link para a pessoa: ${link}` };
}

const aprovacao = z.object({
  pedido_id: z.string().uuid(),
  responsavel_nome: z.string().trim().min(3, "Informe quem autorizou.").max(120),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da autorização."),
  crianca_id: z.string().uuid().nullable(),
});

export async function aprovarPedido(
  _anterior: EstadoDoAcesso,
  dados: FormData,
): Promise<EstadoDoAcesso> {
  const pessoa = await exigirGestao();
  if (!pessoa) return { erro: SEM_PERMISSAO };

  const analise = aprovacao.safeParse({
    pedido_id: dados.get("pedido_id"),
    responsavel_nome: dados.get("responsavel_nome"),
    data: dados.get("data"),
    crianca_id: dados.get("crianca_id") || null,
  });
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  const v = analise.data;

  const arquivo = dados.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Envie a autorização assinada (PDF ou foto)." };
  }

  const supabase = await criarClienteDoServidor();
  const { data: pedido } = await supabase
    .from("pedidos_de_cadastro")
    .select("id, nome_completo, email, status")
    .eq("id", v.pedido_id)
    .maybeSingle();

  // Confere antes de gravar o arquivo, para um pedido já decidido não ter a
  // autorização trocada.
  if (!pedido || pedido.status !== "pendente") return { erro: "Este pedido já foi decidido." };

  const caminho = `autorizacoes/${pedido.id}`;
  const envio = await enviarArquivo(caminho, arquivo);
  if (envio.erro) return { erro: envio.erro };

  const { data: criancaId, error } = await supabase.rpc("aprovar_pedido_de_cadastro", {
    p_pedido: pedido.id,
    p_responsavel_nome: v.responsavel_nome,
    p_data: v.data,
    p_arquivo: caminho,
    p_crianca: v.crianca_id,
  });
  if (error || !criancaId) return { erro: "Não foi possível aprovar. Confira a data e tente de novo." };

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: "aprovou cadastro",
    entidade: "pedidos_de_cadastro",
    entidadeId: pedido.id,
    sensivel: true,
  });

  revalidatePath("/acessos");
  revalidatePath("/criancas");

  const acesso = await liberarAcesso(pessoa.id, {
    tipo: "adolescente",
    nome: pedido.nome_completo,
    email: pedido.email,
    criancas: [criancaId as string],
  });
  return acesso.erro
    ? { sucesso: `Cadastro aprovado, mas sem acesso ao portal: ${acesso.erro}` }
    : { sucesso: `Cadastro aprovado. ${acesso.sucesso}` };
}

export async function recusarPedido(dados: FormData) {
  const pessoa = await exigirGestao();
  if (!pessoa) return;

  const id = String(dados.get("pedido_id"));
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc("recusar_pedido_de_cadastro", { p_pedido: id });
  if (error) return;

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: "recusou cadastro",
    entidade: "pedidos_de_cadastro",
    entidadeId: id,
    sensivel: true,
  });
  revalidatePath("/acessos");
}

const responsavel = z.object({
  nome: z.string().trim().min(3, "Informe o nome do responsável.").max(120),
  email: z.email("Informe um e-mail válido."),
  criancas: z.array(z.string().uuid()).min(1, "Escolha pelo menos uma criança."),
});

export async function convidarResponsavel(
  _anterior: EstadoDoAcesso,
  dados: FormData,
): Promise<EstadoDoAcesso> {
  const pessoa = await exigirGestao();
  if (!pessoa) return { erro: SEM_PERMISSAO };

  const analise = responsavel.safeParse({
    nome: dados.get("nome"),
    email: dados.get("email"),
    criancas: dados.getAll("criancas").map(String),
  });
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };

  const resultado = await liberarAcesso(pessoa.id, { tipo: "responsavel", ...analise.data });
  revalidatePath("/acessos");
  return resultado;
}

/** Link perdido ou vencido: troca o convite por um novo, com os mesmos vínculos. */
export async function reenviarConvite(
  _anterior: EstadoDoAcesso,
  dados: FormData,
): Promise<EstadoDoAcesso> {
  const pessoa = await exigirGestao();
  if (!pessoa) return { erro: SEM_PERMISSAO };

  const supabase = await criarClienteDoServidor();
  const { data: convite } = await supabase
    .from("convites_portal")
    .select("id, tipo, nome, email, aceito_em, convite_portal_criancas(crianca_id)")
    .eq("id", String(dados.get("convite_id")))
    .maybeSingle();

  if (!convite || convite.aceito_em) return { erro: "Este convite já não está pendente." };

  const resultado = await liberarAcesso(pessoa.id, {
    tipo: convite.tipo,
    nome: convite.nome,
    email: convite.email,
    criancas: convite.convite_portal_criancas.map((v: { crianca_id: string }) => v.crianca_id),
  });

  // O antigo só sai depois que o novo existe.
  if (!resultado.erro) await supabase.from("convites_portal").delete().eq("id", convite.id);
  revalidatePath("/acessos");
  return resultado;
}

export async function alternarAcessoDoPortal(dados: FormData) {
  const pessoa = await exigirGestao();
  if (!pessoa) return;

  const id = String(dados.get("conta_id"));
  const ativar = dados.get("ativar") === "sim";

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.from("contas_portal").update({ ativo: ativar }).eq("id", id);
  if (error) return;

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: ativar ? "reativou acesso do portal" : "desativou acesso do portal",
    entidade: "contas_portal",
    entidadeId: id,
    sensivel: true,
  });
  revalidatePath("/acessos");
}

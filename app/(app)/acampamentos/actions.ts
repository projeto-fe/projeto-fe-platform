"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { enviarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { lerValor } from "@/lib/financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export type Estado = { erro?: string; sucesso?: string };

const SO_COORDENACAO = "Só a coordenação faz isso.";

async function entrar() {
  const pessoa = await exigirPessoaLogada();
  return {
    pessoa,
    gestao: pessoa.isAdmin || pessoa.coordenaAlgumaArea,
    supabase: await criarClienteDoServidor(),
  };
}

const atualizar = () => revalidatePath("/acampamentos", "layout");

const vazio = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const id = z.string().uuid();

const acampamento = z
  .object({
    nome: z.string().trim().min(1, "Informe o nome.").max(120),
    local: z.preprocess(vazio, z.string().max(160).nullable()),
    inicio: data,
    fim: data,
    vagas: z.preprocess(vazio, z.coerce.number().int().positive("Vagas: informe um número.").nullable()),
    custo: z.preprocess(
      (v) => (vazio(v) === null ? null : lerValor(String(v))),
      z.number({ error: "Escreva o custo assim: 1.234,56." }).int().nonnegative().nullable(),
    ),
    observacao: z.preprocess(vazio, z.string().max(1000).nullable()),
  })
  .refine((v) => v.fim >= v.inicio, { message: "A volta não pode ser antes da ida." });

export async function salvarAcampamento(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = acampamento.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };

  const alvo = vazio(dados.get("id"));
  const { error } = alvo
    ? await quem.supabase.from("acampamentos").update(analise.data).eq("id", alvo)
    : await quem.supabase.from("acampamentos").insert(analise.data);
  if (error) return { erro: "Não foi possível salvar." };
  atualizar();
  return { sucesso: "Acampamento salvo." };
}

export async function incluirCriancas(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = z
    .object({ acampamento_id: id, criancas: z.array(id).min(1, "Marque pelo menos uma criança.") })
    .safeParse({ acampamento_id: dados.get("acampamento_id"), criancas: dados.getAll("crianca_id") });
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };

  // um insert só: ou cabem todas, ou nenhuma entra
  const { error } = await quem.supabase.from("acampamento_participantes").insert(
    analise.data.criancas.map((crianca_id) => ({
      acampamento_id: analise.data.acampamento_id,
      crianca_id,
    })),
  );
  if (error) {
    return { erro: error.message.includes("vagas") ? error.message : "Não foi possível incluir." };
  }
  atualizar();
  return { sucesso: "Incluído na lista." };
}

export async function retirarCrianca(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const acampamentoId = String(dados.get("acampamento_id"));
  const criancaId = String(dados.get("crianca_id"));
  const { error } = await quem.supabase
    .from("acampamento_participantes")
    .delete()
    .eq("acampamento_id", acampamentoId)
    .eq("crianca_id", criancaId);
  if (error) throw new Error(error.message);
  await registrarAuditoria({
    atorId: quem.pessoa.id,
    acao: "retirou criança do acampamento",
    entidade: "acampamento_participantes",
    entidadeId: criancaId,
    detalhe: { acampamento: acampamentoId },
  });
  atualizar();
}

const autorizacao = z
  .object({
    acampamento_id: id,
    crianca_id: id,
    situacao: z.enum(["autorizada", "enviada", "recusada", "revogada"], { error: "Escolha o que aconteceu." }),
    responsavel_nome: z.string().trim().max(120),
    data,
    observacao: z.string().trim().max(500),
  })
  .refine((v) => v.situacao === "enviada" || v.responsavel_nome.length >= 3, {
    message: "Informe o nome do responsável.",
  });

export async function registrarAutorizacao(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = autorizacao.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  const v = analise.data;

  const enviado = dados.get("arquivo");
  const arquivo = enviado instanceof File && enviado.size > 0 ? enviado : null;
  if (!arquivo && v.situacao === "autorizada") return { erro: "Envie o termo assinado (PDF ou foto)." };

  const registroId = crypto.randomUUID();
  const caminho = arquivo ? `autorizacoes/${registroId}` : null;
  if (arquivo && caminho) {
    const envio = await enviarArquivo(caminho, arquivo);
    if (envio.erro) return { erro: envio.erro };
  }

  const { error } = await quem.supabase.from("documentos_crianca").insert({
    id: registroId,
    crianca_id: v.crianca_id,
    acampamento_id: v.acampamento_id,
    tipo: "saida_acampamento",
    situacao: v.situacao,
    responsavel_nome: v.responsavel_nome || null,
    data: v.data,
    arquivo: caminho,
    observacao: v.observacao || null,
  });
  if (error) return { erro: "Confira a data e tente de novo." };

  await registrarAuditoria({
    atorId: quem.pessoa.id,
    acao: "registrou autorização de acampamento",
    entidade: "documentos_crianca",
    entidadeId: registroId,
    detalhe: { situacao: v.situacao },
    sensivel: true,
  });
  atualizar();
  return { sucesso: "Autorização registrada." };
}

export async function criarItem(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = z
    .object({ acampamento_id: id, rotulo: z.string().trim().min(1, "Escreva o item.").max(80) })
    .safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };

  const { error } = await quem.supabase.from("acampamento_itens").insert(analise.data);
  if (error) return { erro: error.code === "23505" ? "Esse item já existe." : "Não foi possível criar." };
  atualizar();
  return { sucesso: "Item criado." };
}

export async function apagarItem(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const { error } = await quem.supabase.from("acampamento_itens").delete().eq("id", String(dados.get("id")));
  if (error) throw new Error(error.message);
  atualizar();
}

export async function marcarItem(dados: FormData) {
  const quem = await entrar();
  const itemId = String(dados.get("item_id"));
  const criancaId = String(dados.get("crianca_id"));
  const { error } =
    dados.get("marcar") === "sim"
      ? await quem.supabase
          .from("acampamento_marcas")
          .upsert({ item_id: itemId, crianca_id: criancaId }, { onConflict: "item_id,crianca_id", ignoreDuplicates: true })
      : await quem.supabase
          .from("acampamento_marcas")
          .delete()
          .eq("item_id", itemId)
          .eq("crianca_id", criancaId);
  if (error) throw new Error(error.message);
  atualizar();
}

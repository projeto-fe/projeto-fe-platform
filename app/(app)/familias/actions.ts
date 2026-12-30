"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { registrarAuditoria } from "@/lib/auditoria";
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

function atualizar() {
  revalidatePath("/familias", "layout");
  revalidatePath("/mercadinho");
}

const vazio = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const id = z.string().uuid();
const erroDe = (erro: z.ZodError) => ({ erro: erro.issues[0]?.message ?? "Confira os campos." });

const familia = z.object({
  nome: z.string().trim().min(1, "Informe o nome da família.").max(120),
  observacao: z.preprocess(vazio, z.string().max(500).nullable()),
});

export async function salvarFamilia(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = familia.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return erroDe(analise.error);

  const alvo = vazio(dados.get("id"));
  const { error } = alvo
    ? await quem.supabase.from("familias").update(analise.data).eq("id", alvo)
    : await quem.supabase.from("familias").insert(analise.data);
  if (error) return { erro: "Não foi possível salvar." };
  atualizar();
  return { sucesso: "Família salva." };
}

export async function excluirFamilia(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const alvo = String(dados.get("id"));
  // família com compra não sai: o banco recusa, para o histórico não sumir
  const { error } = await quem.supabase.from("familias").delete().eq("id", alvo);
  if (error) throw new Error(error.message);
  await registrarAuditoria({ atorId: quem.pessoa.id, acao: "excluiu família", entidade: "familias", entidadeId: alvo });
  atualizar();
  redirect("/familias");
}

export async function incluirCriancas(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = z
    .object({ familia_id: id, criancas: z.array(id).min(1, "Marque pelo menos uma criança.") })
    .safeParse({ familia_id: dados.get("familia_id"), criancas: dados.getAll("crianca_id") });
  if (!analise.success) return erroDe(analise.error);

  const { error } = await quem.supabase
    .from("familia_criancas")
    .insert(analise.data.criancas.map((crianca_id) => ({ familia_id: analise.data.familia_id, crianca_id })));
  if (error) return { erro: "Não foi possível incluir. Alguma já está em outra família?" };
  atualizar();
  return { sucesso: "Incluído na família." };
}

export async function retirarCrianca(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const { error } = await quem.supabase
    .from("familia_criancas")
    .delete()
    .eq("crianca_id", String(dados.get("crianca_id")));
  if (error) throw new Error(error.message);
  atualizar();
}

const membro = z.object({
  familia_id: id,
  nome: z.string().trim().min(1, "Informe o nome.").max(120),
  parentesco: z.string().trim().min(1, "Informe o parentesco.").max(40),
  data_nascimento: z.preprocess(vazio, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Confira a data.").nullable()),
  telefone: z.preprocess(vazio, z.string().max(20).nullable()),
});

export async function incluirMembro(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = membro.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return erroDe(analise.error);

  const { error } = await quem.supabase.from("familia_membros").insert(analise.data);
  if (error) return { erro: "Não foi possível salvar." };
  atualizar();
  return { sucesso: "Pessoa incluída." };
}

export async function retirarMembro(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const { error } = await quem.supabase.from("familia_membros").delete().eq("id", String(dados.get("id")));
  if (error) throw new Error(error.message);
  atualizar();
}

const produto = z.object({
  nome: z.string().trim().min(1, "Informe o nome do item.").max(80),
  preco: z.coerce.number({ error: "Informe o preço em moedas." }).int("Preço sem vírgula.").positive("Informe o preço em moedas."),
  estoque: z.coerce.number({ error: "Informe o estoque." }).int("Estoque sem vírgula.").min(0, "Estoque não pode ser negativo."),
  ativo: z.enum(["sim", "nao"]).transform((v) => v === "sim"),
});

export async function salvarProduto(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = produto.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return erroDe(analise.error);

  const alvo = vazio(dados.get("id"));
  const { error } = alvo
    ? await quem.supabase.from("produtos").update(analise.data).eq("id", alvo)
    : await quem.supabase.from("produtos").insert(analise.data);
  if (error) return { erro: "Não foi possível salvar." };
  atualizar();
  return { sucesso: "Item salvo." };
}

export async function registrarCompra(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const familiaId = id.safeParse(dados.get("familia_id"));
  if (!familiaId.success) return { erro: "Escolha a família." };

  const itens: { produto_id: string; quantidade: number }[] = [];
  for (const [campo, valor] of dados.entries()) {
    if (!campo.startsWith("qtd:") || !String(valor).trim()) continue;
    const quantidade = Number(valor);
    if (!Number.isInteger(quantidade) || quantidade < 0) return { erro: "Quantidade: use números inteiros." };
    if (quantidade > 0) itens.push({ produto_id: campo.slice(4), quantidade });
  }
  if (itens.length === 0) return { erro: "Escolha ao menos um item." };

  const { error } = await quem.supabase.rpc("registrar_compra", { p_familia: familiaId.data, p_itens: itens });
  // P0001 é recusa da própria regra (saldo, estoque): a frase serve à pessoa
  if (error) return { erro: error.code === "P0001" ? error.message : "Não foi possível registrar a compra." };
  atualizar();
  return { sucesso: "Compra registrada." };
}

export async function cancelarCompra(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const alvo = String(dados.get("id"));
  const { error } = await quem.supabase.rpc("cancelar_compra", { p_compra: alvo });
  if (error) throw new Error(error.message);
  await registrarAuditoria({ atorId: quem.pessoa.id, acao: "cancelou compra", entidade: "compras", entidadeId: alvo });
  atualizar();
}

const ajuda = z.object({
  familia_id: id,
  descricao: z.string().trim().min(1, "Diga como a família ajudou.").max(160),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  moedas: z.coerce
    .number({ error: "Informe as moedas." })
    .int("Moedas sem vírgula.")
    .min(1, "Informe as moedas.")
    .max(10000, "Confira a quantidade de moedas."),
});

export async function registrarAjuda(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = ajuda.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return erroDe(analise.error);

  const { error } = await quem.supabase.from("familia_ajudas").insert(analise.data);
  if (error) return { erro: "Não foi possível registrar a ajuda." };
  atualizar();
  return { sucesso: "Ajuda registrada." };
}

export async function excluirAjuda(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const alvo = String(dados.get("id"));
  const { error } = await quem.supabase.from("familia_ajudas").delete().eq("id", alvo);
  if (error) throw new Error(error.message);
  await registrarAuditoria({ atorId: quem.pessoa.id, acao: "excluiu ajuda de família", entidade: "familia_ajudas", entidadeId: alvo });
  atualizar();
}

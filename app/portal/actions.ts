"use server";

import { revalidatePath } from "next/cache";

import { apagarArquivo, guardarArquivo } from "@/lib/arquivos-dados";
import { TAMANHO_MAXIMO_DO_COMPROVANTE, tipoDoComprovante } from "@/lib/comprovante";
import { notificar } from "@/lib/push-dados";
import { exigirContaDoPortal } from "@/lib/sessao-do-portal";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export async function lerAviso(dados: FormData) {
  await exigirContaDoPortal();
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc("portal_ler_aviso", { p_aviso: String(dados.get("id")) });
  if (error) throw new Error("Não foi possível marcar o aviso.");
  revalidatePath("/portal");
}

async function mudarInscricao(funcao: "portal_pedir_inscricao" | "portal_desistir_da_inscricao", dados: FormData) {
  await exigirContaDoPortal();
  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.rpc(funcao, {
    p_crianca: String(dados.get("crianca")),
    p_atividade: String(dados.get("atividade")),
  });
  if (error) throw new Error("Não foi possível atualizar a inscrição.");
  revalidatePath("/portal");
}

export async function pedirInscricao(dados: FormData) {
  await mudarInscricao("portal_pedir_inscricao", dados);
  notificar("push_destinos_do_pedido", { p_atividade: String(dados.get("atividade")) });
}

export async function desistirDaInscricao(dados: FormData) {
  await mudarInscricao("portal_desistir_da_inscricao", dados);
}

export async function enviarAutorizacao(_: { erro?: string }, dados: FormData): Promise<{ erro?: string }> {
  await exigirContaDoPortal();
  const supabase = await criarClienteDoServidor();
  const crianca = String(dados.get("crianca"));
  const nome = String(dados.get("responsavel") ?? "").trim();
  if (nome.length < 3 || nome.length > 120) return { erro: "Informe o nome de quem assinou." };

  const arquivo = dados.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o arquivo do termo." };
  const tipo = tipoDoComprovante(arquivo.name);
  if (!tipo) return { erro: "Envie um PDF, JPEG, PNG ou WEBP." };
  if (arquivo.size > TAMANHO_MAXIMO_DO_COMPROVANTE) return { erro: "O arquivo precisa ter no máximo 4 MB." };

  // confere antes de guardar: quem não é responsável não ocupa o armazenamento
  const { data } = await supabase.rpc("portal_envio_de_autorizacao", { p_crianca: crianca });
  const atual = (data as { status: string | null }[] | null)?.[0];
  if (!atual) return { erro: "Só o responsável envia a autorização." };
  if (atual.status === "pendente") return { erro: "Já há um envio esperando a coordenação." };

  const id = crypto.randomUUID();
  const caminho = `imagem/${id}`;
  const guardado = await guardarArquivo(caminho, arquivo, tipo);
  if (guardado.erro) return guardado;

  const { error } = await supabase.rpc("portal_enviar_autorizacao", { p_id: id, p_crianca: crianca, p_nome: nome });
  if (error) {
    await apagarArquivo(caminho);
    return { erro: "Não foi possível enviar. Tente de novo." };
  }

  notificar("push_destinos_do_envio", { p_crianca: crianca });
  revalidatePath("/portal");
  return {};
}

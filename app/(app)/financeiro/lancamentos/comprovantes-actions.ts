"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { apagarArquivo, guardarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { TAMANHO_MAXIMO_DO_COMPROVANTE, tipoDoComprovante } from "@/lib/comprovante";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

const SEM_ACESSO = "Você não tem acesso ao financeiro.";

const envio = z.object({ lancamento_id: z.string().uuid(), arquivo: z.instanceof(File) });

export async function anexarComprovante(dados: FormData): Promise<{ erro?: string }> {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return { erro: SEM_ACESSO };

  const analise = envio.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: "Escolha um arquivo." };
  const { lancamento_id, arquivo } = analise.data;

  const tipo = tipoDoComprovante(arquivo.name);
  if (!tipo) return { erro: "Envie um PDF, JPEG, PNG ou WEBP." };
  if (arquivo.size === 0) return { erro: "O arquivo está vazio." };
  if (arquivo.size > TAMANHO_MAXIMO_DO_COMPROVANTE) return { erro: "O arquivo precisa ter no máximo 4 MB." };

  const caminho = `comprovantes/${crypto.randomUUID()}`;
  const guardado = await guardarArquivo(caminho, arquivo, tipo);
  if (guardado.erro) return guardado;

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase
    .from("fin_comprovantes")
    .insert({ lancamento_id, nome_arquivo: arquivo.name.slice(-200), caminho });
  if (error) {
    await apagarArquivo(caminho);
    return { erro: "Não foi possível anexar o comprovante." };
  }

  await registrarAuditoria({ atorId: pessoa.id, acao: "anexou comprovante", entidade: "fin_lancamentos", entidadeId: lancamento_id, sensivel: true });
  revalidatePath("/financeiro/lancamentos");
  return {};
}

export async function excluirComprovante(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) throw new Error(SEM_ACESSO);
  const id = z.string().uuid().parse(dados.get("id"));

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase
    .from("fin_comprovantes")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);

  await registrarAuditoria({ atorId: pessoa.id, acao: "excluiu comprovante", entidade: "fin_comprovantes", entidadeId: id, sensivel: true });
  revalidatePath("/financeiro/lancamentos");
}

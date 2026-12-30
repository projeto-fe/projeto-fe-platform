"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { apagarArquivo, guardarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { TAMANHO_MAXIMO_DO_EXTRATO, tipoDoExtrato } from "@/lib/relatorio";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

const SEM_ACESSO = "Você não tem acesso ao financeiro.";

const envio = z.object({
  conta_id: z.string().uuid(),
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  arquivo: z.instanceof(File),
});

export async function enviarExtrato(dados: FormData): Promise<{ erro?: string }> {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return { erro: SEM_ACESSO };

  const analise = envio.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: "Escolha um arquivo." };
  const { conta_id, mes, arquivo } = analise.data;

  const tipo = tipoDoExtrato(arquivo.name);
  if (!tipo) return { erro: "Envie o extrato em OFX, PDF, CSV, TXT, XLS ou XLSX." };
  if (arquivo.size === 0) return { erro: "O arquivo está vazio." };
  if (arquivo.size > TAMANHO_MAXIMO_DO_EXTRATO) return { erro: "O arquivo precisa ter no máximo 4 MB." };

  // caminho novo a cada envio: um extrato nunca sobrescreve outro
  const caminho = `extratos/${crypto.randomUUID()}`;
  const guardado = await guardarArquivo(caminho, arquivo, tipo);
  if (guardado.erro) return guardado;

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase
    .from("fin_extratos_bancarios")
    .insert({ conta_id, mes: `${mes}-01`, nome_arquivo: arquivo.name.slice(-200), caminho });
  if (error) {
    await apagarArquivo(caminho);
    return { erro: "Não foi possível registrar o extrato." };
  }

  await registrarAuditoria({ atorId: pessoa.id, acao: "enviou extrato do banco", entidade: "fin_contas", entidadeId: conta_id, sensivel: true });
  revalidatePath("/financeiro/relatorios");
  return {};
}

export async function excluirExtrato(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) throw new Error(SEM_ACESSO);
  const id = z.string().uuid().parse(dados.get("id"));

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase
    .from("fin_extratos_bancarios")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);

  await registrarAuditoria({ atorId: pessoa.id, acao: "excluiu extrato do banco", entidade: "fin_extratos_bancarios", entidadeId: id, sensivel: true });
  revalidatePath("/financeiro/relatorios");
}

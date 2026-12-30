"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { existeArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { notificar } from "@/lib/push-dados";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

type Estado = { erro?: string; sucesso?: string };

const decisao = z.object({
  envio: z.string().uuid(),
  aprovar: z.enum(["sim", "nao"]),
  motivo: z.string().trim().max(300, "O motivo passou de 300 letras.").default(""),
  valida_ate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Confira a validade.").default(""),
});

export async function decidirAutorizacao(_: Estado, dados: FormData): Promise<Estado> {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) return { erro: "Só a coordenação faz isso." };

  const analise = decisao.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  const { envio, aprovar, motivo, valida_ate } = analise.data;

  // o envio pode ter sido gravado sem o arquivo ter chegado
  if (aprovar === "sim" && !(await existeArquivo(`imagem/${envio}`))) {
    return { erro: "O arquivo não chegou. Recuse e peça um novo envio." };
  }

  const supabase = await criarClienteDoServidor();
  const { data, error } = await supabase.rpc("decidir_envio_de_autorizacao", {
    p_envio: envio,
    p_aprovar: aprovar === "sim",
    p_motivo: motivo || null,
    p_valida_ate: valida_ate || null,
  });
  if (error) return { erro: "Não foi possível salvar. Recarregue a página e tente de novo." };

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: aprovar === "sim" ? "aprovou autorização enviada pela família" : "recusou autorização enviada pela família",
    entidade: "envios_de_autorizacao",
    entidadeId: envio,
    sensivel: true,
  });
  notificar("push_destinos_da_autorizacao", { p_envio: envio });
  revalidatePath(`/criancas/${data}`);
  revalidatePath("/pessoas");
  return { sucesso: aprovar === "sim" ? "Autorização registrada." : "Envio recusado." };
}

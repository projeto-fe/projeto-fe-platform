"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { enviarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export type EstadoDoRegistro = { erro?: string; sucesso?: string };

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const registro = z
  .object({
    crianca_id: z.string().uuid(),
    situacao: z.enum(["enviada", "autorizada", "recusada", "revogada"]),
    responsavel_nome: z.string().trim().max(120),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
    valida_ate: data.nullable(),
    observacao: z.string().trim().max(500, "A observação passou de 500 letras."),
  })
  .refine((v) => v.situacao === "enviada" || v.responsavel_nome.length >= 3, {
    message: "Informe o nome do responsável.",
  })
  .refine((v) => !v.valida_ate || v.valida_ate >= v.data, {
    message: "A validade não pode ser antes da data.",
  });

export async function registrarImagem(
  _anterior: EstadoDoRegistro,
  dados: FormData,
): Promise<EstadoDoRegistro> {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) {
    return { erro: "Apenas coordenação ou administração registra autorização." };
  }

  const analise = registro.safeParse({
    crianca_id: dados.get("crianca_id"),
    situacao: dados.get("situacao"),
    responsavel_nome: dados.get("responsavel_nome") ?? "",
    data: dados.get("data"),
    valida_ate: dados.get("valida_ate") || null,
    observacao: dados.get("observacao") ?? "",
  });
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  const v = analise.data;

  const id = crypto.randomUUID();
  const arquivo = dados.get("arquivo");
  let caminho: string | null = null;

  if (arquivo instanceof File && arquivo.size > 0) {
    caminho = `imagem/${id}`;
    const envio = await enviarArquivo(caminho, arquivo);
    if (envio.erro) return { erro: envio.erro };
  } else if (v.situacao === "autorizada") {
    return { erro: "Envie o termo assinado (PDF ou foto)." };
  }

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.from("documentos_crianca").insert({
    id,
    crianca_id: v.crianca_id,
    situacao: v.situacao,
    responsavel_nome: v.responsavel_nome || null,
    data: v.data,
    valida_ate: v.situacao === "autorizada" ? v.valida_ate : null,
    arquivo: caminho,
    observacao: v.observacao || null,
  });
  if (error) return { erro: "Não foi possível registrar. Confira a data e tente de novo." };

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: "registrou autorização de imagem",
    entidade: "documentos_crianca",
    entidadeId: id,
    detalhe: { situacao: v.situacao },
    sensivel: true,
  });

  revalidatePath("/autorizacoes");
  revalidatePath(`/autorizacoes/${v.crianca_id}`);
  revalidatePath("/");
  return { sucesso: "Registrado." };
}

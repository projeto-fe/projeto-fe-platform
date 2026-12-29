import { z } from "zod";

import { enviarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import type { criarClienteDoServidor } from "@/lib/supabase/server";

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const registro = z
  .object({
    situacao: z.enum(["enviada", "autorizada", "recusada", "revogada"]),
    responsavel_nome: z.string().trim().max(120),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da autorização de imagem."),
    valida_ate: data.nullable(),
    observacao: z.string().trim().max(500, "A observação passou de 500 letras."),
  })
  .refine((v) => v.situacao === "enviada" || v.responsavel_nome.length >= 3, {
    message: "Uso de imagem: informe o nome do responsável.",
  })
  .refine((v) => !v.valida_ate || v.valida_ate >= v.data, {
    message: "Uso de imagem: a validade não pode ser antes da data.",
  });

export type RegistroDeImagem = z.infer<typeof registro> & { arquivo: File | null };

/**
 * Lê a parte de uso de imagem do cadastro. `null` quando não há nada a
 * registrar. Confere tudo antes de qualquer gravação.
 */
export function lerRegistroDeImagem(dados: FormData): { registro?: RegistroDeImagem | null; erro?: string } {
  if (!dados.get("imagem_situacao")) return { registro: null };

  const analise = registro.safeParse({
    situacao: dados.get("imagem_situacao"),
    responsavel_nome: dados.get("imagem_responsavel") ?? "",
    data: dados.get("imagem_data"),
    valida_ate: dados.get("imagem_valida_ate") || null,
    observacao: dados.get("imagem_observacao") ?? "",
  });
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira o uso de imagem." };

  const enviado = dados.get("arquivo");
  const arquivo = enviado instanceof File && enviado.size > 0 ? enviado : null;
  if (!arquivo && analise.data.situacao === "autorizada") {
    return { erro: "Envie o termo de imagem assinado (PDF ou foto)." };
  }

  return { registro: { ...analise.data, arquivo } };
}

/** Grava o acontecimento. Quem pode gravar, o banco decide. */
export async function gravarRegistroDeImagem(
  supabase: Awaited<ReturnType<typeof criarClienteDoServidor>>,
  autorId: string,
  criancaId: string,
  v: RegistroDeImagem,
): Promise<{ erro?: string }> {
  const id = crypto.randomUUID();
  const caminho = v.arquivo ? `imagem/${id}` : null;

  if (v.arquivo && caminho) {
    const envio = await enviarArquivo(caminho, v.arquivo);
    if (envio.erro) return { erro: envio.erro };
  }

  const { error } = await supabase.from("documentos_crianca").insert({
    id,
    crianca_id: criancaId,
    situacao: v.situacao,
    responsavel_nome: v.responsavel_nome || null,
    data: v.data,
    valida_ate: v.situacao === "autorizada" ? v.valida_ate : null,
    arquivo: caminho,
    observacao: v.observacao || null,
  });
  if (error) return { erro: "Confira a data e tente de novo." };

  await registrarAuditoria({
    atorId: autorId,
    acao: "registrou autorização de imagem",
    entidade: "documentos_crianca",
    entidadeId: id,
    detalhe: { situacao: v.situacao },
    sensivel: true,
  });
  return {};
}

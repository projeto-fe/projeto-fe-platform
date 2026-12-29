"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { PresencaDitada } from "@/lib/ditado";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

const lancamento = z.object({
  atividade_id: z.string().uuid(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  crianca_id: z.string().uuid().optional(),
  usuario_id: z.string().uuid().optional(),
  status: z.enum(["presente", "falta", "falta_justificada"]),
});

async function abrirChamada(
  supabase: Awaited<ReturnType<typeof criarClienteDoServidor>>,
  atividadeId: string,
  data: string,
  pessoaId: string,
): Promise<{ id: string; erro?: undefined } | { erro: string }> {
  const existente = await supabase
    .from("chamadas")
    .select("id")
    .eq("atividade_id", atividadeId)
    .eq("data", data)
    .maybeSingle();

  if (existente.data) return { id: existente.data.id };

  const criada = await supabase
    .from("chamadas")
    .insert({ atividade_id: atividadeId, data, aberta_por: pessoaId })
    .select("id")
    .single();

  if (criada.error || !criada.data) {
    if (criada.error?.message.includes("row-level security")) {
      return { erro: "Sem vínculo com esta atividade, sem abrir a chamada." };
    }
    return { erro: "Não foi possível abrir a chamada. Tente de novo." };
  }

  return { id: criada.data.id };
}

export type EstadoDaPresenca = { erro?: string };

/**
 * Encontra a chamada da atividade nesta data, criando na primeira vez, e
 * lança ou corrige a presença de uma pessoa. Diferente da pontuação, o
 * upsert sobrescreve direto: não é evento imutável (Spec 0005).
 */
export async function lancarPresenca(
  _anterior: EstadoDaPresenca,
  dados: FormData,
): Promise<EstadoDaPresenca> {
  const pessoa = await exigirPessoaLogada();

  const analise = lancamento.safeParse({
    atividade_id: dados.get("atividade_id"),
    data: dados.get("data"),
    crianca_id: dados.get("crianca_id") || undefined,
    usuario_id: dados.get("usuario_id") || undefined,
    status: dados.get("status"),
  });

  if (!analise.success) return { erro: "Confira os campos." };
  if (!analise.data.crianca_id && !analise.data.usuario_id) {
    return { erro: "Presença precisa de uma pessoa." };
  }

  const supabase = await criarClienteDoServidor();

  const chamada = await abrirChamada(supabase, analise.data.atividade_id, analise.data.data, pessoa.id);
  if (chamada.erro !== undefined) return { erro: chamada.erro };

  const { error } = await supabase.from("presencas").upsert(
    {
      chamada_id: chamada.id,
      crianca_id: analise.data.crianca_id ?? null,
      usuario_id: analise.data.usuario_id ?? null,
      status: analise.data.status,
      registrado_por: pessoa.id,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: analise.data.crianca_id ? "chamada_id,crianca_id" : "chamada_id,usuario_id" },
  );

  if (error) return { erro: "Não foi possível lançar a presença. Tente de novo." };

  revalidatePath(`/calendario/${analise.data.atividade_id}/${analise.data.data}`);
  revalidatePath(`/criancas/${analise.data.crianca_id ?? ""}`);
  return {};
}

const emLote = z.object({
  atividade_id: z.string().uuid(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  presencas: z
    .array(
      z.object({
        criancaId: z.string().uuid(),
        status: z.enum(["presente", "falta", "falta_justificada"]),
      }),
    )
    .min(1)
    .max(200),
});

/** A chamada ditada, confirmada de uma vez. */
export async function lancarPresencas(
  atividadeId: string,
  data: string,
  presencas: PresencaDitada[],
): Promise<EstadoDaPresenca> {
  const pessoa = await exigirPessoaLogada();

  const analise = emLote.safeParse({ atividade_id: atividadeId, data, presencas });
  if (!analise.success) return { erro: "Confira os campos." };

  const supabase = await criarClienteDoServidor();
  const chamada = await abrirChamada(supabase, atividadeId, data, pessoa.id);
  if (chamada.erro !== undefined) return { erro: chamada.erro };

  const agora = new Date().toISOString();
  const { error } = await supabase.from("presencas").upsert(
    analise.data.presencas.map((p) => ({
      chamada_id: chamada.id,
      crianca_id: p.criancaId,
      usuario_id: null,
      status: p.status,
      registrado_por: pessoa.id,
      atualizado_em: agora,
    })),
    { onConflict: "chamada_id,crianca_id" },
  );

  if (error) return { erro: "Não foi possível lançar a presença. Tente de novo." };

  revalidatePath(`/calendario/${atividadeId}/${data}`);
  for (const p of analise.data.presencas) revalidatePath(`/criancas/${p.criancaId}`);
  return {};
}

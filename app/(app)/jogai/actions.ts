"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { acharDuplicado, haQuantoTempo, JANELA_DE_DUPLICIDADE_EM_MINUTOS } from "@/lib/pontuacao";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export type EstadoDoLancamento = {
  erro?: string;
  sucesso?: string;
  /** Nada foi lançado: já existe um igual e a pessoa precisa confirmar. */
  duplicado?: { ids: string[]; avisos: string[] };
};

const itens = z
  .array(
    z.object({
      crianca_id: z.string().uuid("Escolha uma criança."),
      motivo_id: z.string().uuid("Escolha o motivo."),
    }),
  )
  .min(1, "Escolha ao menos uma criança e o motivo.")
  .max(200, "Muitas crianças de uma vez. Divida em dois lançamentos.");

/**
 * Cada `item` é um par "criança:motivo". Ou entram todos, ou nenhum: o envio é
 * um único insert.
 */
export async function lancarPonto(
  _anterior: EstadoDoLancamento,
  dados: FormData,
): Promise<EstadoDoLancamento> {
  const pessoa = await exigirPessoaLogada();

  const atividade = z
    .string()
    .uuid()
    .nullable()
    .safeParse(dados.get("atividade_id") || null);
  const analise = itens.safeParse(
    [...new Set(dados.getAll("item").map(String))].map((par) => {
      const [crianca_id, motivo_id] = par.split(":");
      return { crianca_id, motivo_id };
    }),
  );

  if (!analise.success || !atividade.success) {
    return { erro: analise.error?.issues[0]?.message ?? "Confira os campos." };
  }

  const supabase = await criarClienteDoServidor();

  const idsDeCriancas = [...new Set(analise.data.map((i) => i.crianca_id))];
  const corte = new Date(Date.now() - JANELA_DE_DUPLICIDADE_EM_MINUTOS * 60_000).toISOString();
  const recentes = await supabase
    .from("pontuacao_eventos")
    .select("id, crianca_id, motivo_id, lancado_por, lancado_em, estorna_evento_id")
    .in("crianca_id", idsDeCriancas)
    .gte("lancado_em", corte);

  if (recentes.error) return { erro: "Não foi possível lançar. Tente de novo." };

  const repetidos = analise.data.flatMap((item) => {
    const daCrianca = recentes.data.filter((e) => e.crianca_id === item.crianca_id);
    const evento = acharDuplicado(daCrianca, item.motivo_id);
    return evento ? [{ item, evento }] : [];
  });

  // A confirmação vale para os lançamentos que a pessoa viu, e só eles. Se ela
  // trocou a criança ou o motivo, ou chegou outro igual nesse meio tempo,
  // aparece um id novo e o aviso volta.
  const vistos = new Set(dados.getAll("duplicado_visto").map(String));

  if (repetidos.some((r) => !vistos.has(r.evento.id))) {
    const [criancas, motivos, autores] = await Promise.all([
      supabase.from("criancas").select("id, nome_completo").in("id", idsDeCriancas),
      supabase.from("motivos_pontuacao").select("id, rotulo"),
      supabase.from("perfis").select("id, nome").in("id", repetidos.map((r) => r.evento.lancado_por)),
    ]);
    const nomeDaCrianca = new Map((criancas.data ?? []).map((c) => [c.id, c.nome_completo]));
    const rotulo = new Map((motivos.data ?? []).map((m) => [m.id, m.rotulo]));
    const nomeDoAutor = new Map((autores.data ?? []).map((p) => [p.id, p.nome]));

    return {
      duplicado: {
        ids: repetidos.map((r) => r.evento.id),
        avisos: repetidos.map(({ item, evento }) => {
          const quem =
            evento.lancado_por === pessoa.id
              ? "você"
              : (nomeDoAutor.get(evento.lancado_por) ?? "outra pessoa");
          return `${nomeDaCrianca.get(item.crianca_id) ?? "Esta criança"} já recebeu “${rotulo.get(item.motivo_id) ?? "este motivo"}” ${haQuantoTempo(evento.lancado_em)}, lançado por ${quem}.`;
        }),
      },
    };
  }

  // valor_aplicado vai como zero de propósito: um gatilho no banco substitui
  // pelo valor do catálogo. O cliente não decide quanto vale um ponto.
  const { error } = await supabase.from("pontuacao_eventos").insert(
    analise.data.map((item) => ({
      ...item,
      atividade_id: atividade.data,
      valor_aplicado: 0,
      lancado_por: pessoa.id,
    })),
  );

  if (error) return { erro: "Não foi possível lançar. Tente de novo." };

  revalidatePath("/jogai");
  revalidatePath("/");
  revalidatePath("/ranking");
  updateTag("ranking");
  const total = analise.data.length;
  return { sucesso: total === 1 ? "Ponto lançado." : `${total} pontos lançados.` };
}

export async function estornarLancamento(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) return;

  const eventoId = String(dados.get("evento_id"));
  const criancaId = String(dados.get("crianca_id"));

  const supabase = await criarClienteDoServidor();

  // Estorno é um evento novo apontando para o original. O gatilho calcula o
  // valor inverso e copia a criança. Nada é apagado nem reescrito.
  await supabase.from("pontuacao_eventos").insert({
    crianca_id: criancaId,
    valor_aplicado: 0,
    lancado_por: pessoa.id,
    estorna_evento_id: eventoId,
  });

  revalidatePath("/jogai");
  revalidatePath("/");
  revalidatePath("/ranking");
  updateTag("ranking");
}

/**
 * Exclusão de verdade, só administrador (ADR 0016). Se o lançamento já tem
 * estorno, apaga os dois: a chave estrangeira do estorno não deixaria
 * apagar só o original com o estorno ainda apontando pra ele.
 */
export async function excluirLancamento(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin) return;

  const eventoId = String(dados.get("evento_id"));
  const supabase = await criarClienteDoServidor();

  await supabase.from("pontuacao_eventos").delete().eq("estorna_evento_id", eventoId);
  await supabase.from("pontuacao_eventos").delete().eq("id", eventoId);

  revalidatePath("/jogai");
  revalidatePath("/");
  revalidatePath("/ranking");
  updateTag("ranking");
}

export type EstadoDoMotivo = { erro?: string; sucesso?: string };

const novoMotivo = z.object({
  rotulo: z.string().trim().min(2, "Informe um texto com pelo menos duas letras.").max(80),
  valor: z.coerce.number().int().refine((v) => v !== 0, "O valor não pode ser zero."),
});

/** Catálogo de motivos: só administrador mexe, e o valor nunca é zero (ADR 0003). */
export async function criarMotivo(
  _anterior: EstadoDoMotivo,
  dados: FormData,
): Promise<EstadoDoMotivo> {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin) return { erro: "Apenas administradores mexem no catálogo de motivos." };

  const analise = novoMotivo.safeParse({
    rotulo: dados.get("rotulo"),
    valor: dados.get("valor"),
  });

  if (!analise.success) {
    return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  }

  const supabase = await criarClienteDoServidor();
  const { count } = await supabase
    .from("motivos_pontuacao")
    .select("id", { count: "exact", head: true });

  const { error } = await supabase.from("motivos_pontuacao").insert({
    rotulo: analise.data.rotulo,
    valor: analise.data.valor,
    ordem: count ?? 0,
  });

  if (error) {
    if (error.message.includes("duplicate") || error.message.includes("unique")) {
      return { erro: "Já existe um motivo com este texto." };
    }
    return { erro: "Não foi possível criar. Tente de novo." };
  }

  revalidatePath("/jogai");
  return { sucesso: "Motivo criado." };
}

const edicaoDoMotivo = z.object({
  id: z.string().uuid(),
  rotulo: z.string().trim().min(2, "Informe um texto com pelo menos duas letras.").max(80),
  valor: z.coerce.number().int().refine((v) => v !== 0, "O valor não pode ser zero."),
});

export async function editarMotivo(
  _anterior: EstadoDoMotivo,
  dados: FormData,
): Promise<EstadoDoMotivo> {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin) return { erro: "Apenas administradores mexem no catálogo de motivos." };

  const analise = edicaoDoMotivo.safeParse({
    id: dados.get("id"),
    rotulo: dados.get("rotulo"),
    valor: dados.get("valor"),
  });

  if (!analise.success) {
    return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  }

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase
    .from("motivos_pontuacao")
    .update({ rotulo: analise.data.rotulo, valor: analise.data.valor })
    .eq("id", analise.data.id);

  if (error) {
    if (error.message.includes("duplicate") || error.message.includes("unique")) {
      return { erro: "Já existe um motivo com este texto." };
    }
    return { erro: "Não foi possível salvar. Tente de novo." };
  }

  revalidatePath("/jogai");
  return { sucesso: "Motivo atualizado. Pontos já lançados continuam com o valor de antes." };
}

/**
 * Apaga de vez. Só administrador, e só enquanto nenhum ponto já lançado usou
 * este motivo — o banco recusaria de qualquer forma (`on delete restrict`),
 * aqui é só a mensagem amigável.
 */
export async function excluirMotivo(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin) return;

  const id = String(dados.get("id"));
  const supabase = await criarClienteDoServidor();

  const { count } = await supabase
    .from("pontuacao_eventos")
    .select("id", { count: "exact", head: true })
    .eq("motivo_id", id);

  if ((count ?? 0) > 0) return;

  await supabase.from("motivos_pontuacao").delete().eq("id", id);

  revalidatePath("/jogai");
}

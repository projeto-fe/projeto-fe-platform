"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { notificar } from "@/lib/push-dados";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export type Estado = { erro?: string; sucesso?: string };

const SO_COORDENACAO = "Só a coordenação publica avisos.";

async function entrar() {
  const pessoa = await exigirPessoaLogada();
  return {
    gestao: pessoa.isAdmin || pessoa.coordenaAlgumaArea,
    supabase: await criarClienteDoServidor(),
  };
}

// o sino mora no layout, então a revalidação é dele
const atualizar = () => revalidatePath("/", "layout");

const aviso = z.object({
  titulo: z.string().trim().min(1, "Escreva o título.").max(120),
  texto: z.string().trim().min(1, "Escreva o aviso.").max(2000, "O aviso passou de 2000 letras."),
  publico: z.enum(["todos", "equipe", "familias", "adolescentes"], { error: "Escolha para quem é." }),
});

export async function publicarAviso(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem.gestao) return { erro: SO_COORDENACAO };
  const analise = aviso.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };

  const { data, error } = await quem.supabase.from("avisos").insert(analise.data).select("id").single();
  if (error) return { erro: "Não foi possível publicar." };
  notificar("push_destinos_do_aviso", { p_aviso: data.id });
  atualizar();
  return { sucesso: "Aviso publicado." };
}

export async function excluirAviso(dados: FormData) {
  const quem = await entrar();
  if (!quem.gestao) throw new Error(SO_COORDENACAO);
  const { error } = await quem.supabase.from("avisos").delete().eq("id", String(dados.get("id")));
  if (error) throw new Error(error.message);
  atualizar();
}

export async function marcarComoLido(dados: FormData) {
  const quem = await entrar();
  const { error } = await quem.supabase
    .from("avisos_lidos")
    .upsert({ aviso_id: String(dados.get("id")) }, { onConflict: "aviso_id,conta_id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  atualizar();
}

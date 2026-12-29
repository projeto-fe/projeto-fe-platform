import type { SituacaoDeImagem } from "@/lib/imagem";
import type { criarClienteDoServidor } from "@/lib/supabase/server";

import type { ImagemDaCrianca } from "./valores";

/**
 * Situação e histórico do uso de imagem de uma criança. A situação vem para
 * toda a equipe; o histórico, o banco só entrega à coordenação.
 */
export async function carregarImagem(
  supabase: Awaited<ReturnType<typeof criarClienteDoServidor>>,
  criancaId: string,
): Promise<ImagemDaCrianca> {
  const [situacoes, historico] = await Promise.all([
    supabase.rpc("situacoes_de_imagem"),
    supabase
      .from("documentos_crianca")
      .select("id, situacao, responsavel_nome, data, valida_ate, arquivo, observacao")
      .eq("crianca_id", criancaId)
      .eq("tipo", "uso_de_imagem")
      .order("registrado_em", { ascending: false }),
  ]);

  const vigente = (
    (situacoes.data ?? []) as { crianca_id: string; situacao: SituacaoDeImagem }[]
  ).find((s) => s.crianca_id === criancaId);

  return {
    // sem resposta do banco, a situação é desconhecida, e não "sem registro"
    situacao: situacoes.error ? null : (vigente?.situacao ?? "sem_registro"),
    historico: (historico.data ?? []) as ImagemDaCrianca["historico"],
  };
}

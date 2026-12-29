import { hojeEmSaoPaulo } from "@/lib/financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import type { OpcoesDoLancamento } from "./dialogos";

type Nomeado = { id: string; nome: string; ativo: boolean };

const opcoesDe = (linhas: Nomeado[] | null, prefixo = "") =>
  (linhas ?? []).filter((l) => l.ativo).map((l) => ({ value: `${prefixo}${l.id}`, label: l.nome }));

/** Listas que os diálogos precisam, e os nomes para escrever nas linhas. */
export async function carregarOpcoes() {
  const supabase = await criarClienteDoServidor();
  const [categorias, contas, cartoes, parceiros, verbas, areas] = await Promise.all([
    supabase.from("fin_categorias").select("id, nome, tipo, ativo").order("nome"),
    supabase.from("fin_contas").select("id, nome, ativo").order("nome"),
    supabase.from("fin_cartoes").select("id, nome, ativo").order("nome"),
    supabase.from("fin_parceiros").select("id, nome, ativo").order("nome"),
    supabase.from("fin_verbas").select("id, nome, ativo").order("nome"),
    supabase.from("areas").select("id, nome, ativo").order("nome"),
  ]);

  const nomes = new Map<string, string>(
    [categorias, contas, cartoes, parceiros, verbas, areas].flatMap((r) =>
      (r.data ?? []).map((l) => [l.id, l.nome] as const),
    ),
  );

  const doTipo = (tipo: string) => opcoesDe((categorias.data ?? []).filter((c) => c.tipo === tipo));

  const opcoes: OpcoesDoLancamento = {
    hoje: hojeEmSaoPaulo(),
    categorias: { receita: doTipo("receita"), despesa: doTipo("despesa") },
    contas: opcoesDe(contas.data, "conta:"),
    cartoes: opcoesDe(cartoes.data, "cartao:"),
    parceiros: opcoesDe(parceiros.data),
    verbas: opcoesDe(verbas.data),
    areas: opcoesDe(areas.data),
  };

  return { opcoes, contasSimples: opcoesDe(contas.data), nomes };
}

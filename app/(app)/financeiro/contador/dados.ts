import type { criarClienteDoServidor } from "@/lib/supabase/server";

import { carregarOpcoes } from "../dados";

type Cliente = Awaited<ReturnType<typeof criarClienteDoServidor>>;

const FALHOU = "Não foi possível montar o relatório.";

export type CaixaDaConta = {
  conta_id: string;
  nome: string;
  saldo_inicial: number;
  entradas: number;
  saidas: number;
  saldo_final: number;
};

export async function resumoDoMes(supabase: Cliente, inicio: string) {
  const [caixa, categorias, contas] = await Promise.all([
    supabase.rpc("fin_caixa_do_mes", { p_mes: inicio }),
    supabase.rpc("fin_categorias_no_caixa", { p_mes: inicio }),
    supabase.from("fin_contas").select("id, nome, tipo, ativo").order("nome"),
  ]);
  if (caixa.error || categorias.error || contas.error) throw new Error(FALHOU);

  const porConta = new Map((caixa.data as Omit<CaixaDaConta, "nome">[]).map((c) => [c.conta_id, c]));
  return {
    todasAsContas: contas.data as { id: string; nome: string; tipo: "banco" | "caixa"; ativo: boolean }[],
    // conta arquivada só aparece se ainda tem saldo ou movimento no mês
    contas: contas.data.flatMap((c) => {
      const v = porConta.get(c.id);
      return v && (c.ativo || v.saldo_inicial || v.entradas || v.saidas) ? [{ ...v, nome: c.nome as string }] : [];
    }),
    categorias: categorias.data as { tipo: "receita" | "despesa"; categoria: string; total: number }[],
  };
}

const PAGINA = 1000;

/** A API devolve no máximo mil linhas por vez; o relatório não pode sair cortado. */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const linhas: T[] = [];
  for (;;) {
    const { data, error } = await pagina(linhas.length, linhas.length + PAGINA - 1);
    if (error) throw new Error(FALHOU);
    const lote = data as T[];
    linhas.push(...lote);
    if (lote.length < PAGINA) return linhas;
  }
}

type Lancamento = {
  tipo: "receita" | "despesa";
  descricao: string;
  valor: number;
  vencimento: string;
  quitado_em: string | null;
  categoria_id: string;
  parceiro_id: string | null;
  conta_id: string | null;
  cartao_id: string | null;
  verba_id: string | null;
  area_id: string | null;
  parcela: number | null;
  parcelas: number | null;
};

/**
 * O que foi pago ou recebido no mês, as transferências, e o que venceu no mês e
 * segue em aberto. Saída vai com valor negativo.
 */
export async function lancamentosDoMes(supabase: Cliente, inicio: string, fim: string) {
  const extrato = () => supabase.from("fin_extrato").select("*").order("vencimento").order("id");
  const [quitados, abertos, transferencias, { nomes }] = await Promise.all([
    todas<Lancamento>((de, ate) => extrato().gte("quitado_em", inicio).lt("quitado_em", fim).range(de, ate)),
    todas<Lancamento>((de, ate) =>
      extrato().is("quitado_em", null).gte("vencimento", inicio).lt("vencimento", fim).range(de, ate),
    ),
    todas<{ de_conta_id: string; para_conta_id: string; valor: number; data: string }>((de, ate) =>
      supabase
        .from("fin_transferencias")
        .select("de_conta_id, para_conta_id, valor, data")
        .is("excluido_em", null)
        .gte("data", inicio)
        .lt("data", fim)
        .order("data")
        .order("id")
        .range(de, ate),
    ),
    carregarOpcoes(),
  ]);
  const nome = (id: string | null) => (id ? (nomes.get(id) ?? "") : "");

  const linhas = [...quitados, ...abertos].map((l) => ({
    pagoEm: l.quitado_em,
    vencimento: l.vencimento,
    tipo: l.tipo === "receita" ? "Receita" : "Despesa",
    descricao: l.parcelas ? `${l.descricao} (${l.parcela}/${l.parcelas})` : l.descricao,
    categoria: nome(l.categoria_id),
    parceiro: nome(l.parceiro_id),
    origem: nome(l.cartao_id ?? l.conta_id),
    verba: nome(l.verba_id),
    area: nome(l.area_id),
    valor: l.tipo === "receita" ? l.valor : -l.valor,
  }));

  // uma linha em cada conta, para o mês fechar conta por conta
  const movidas = transferencias.flatMap((t) =>
    [
      { conta: t.de_conta_id, outra: `para ${nome(t.para_conta_id)}`, valor: -t.valor },
      { conta: t.para_conta_id, outra: `de ${nome(t.de_conta_id)}`, valor: t.valor },
    ].map((m) => ({
      pagoEm: t.data,
      vencimento: t.data,
      tipo: "Transferência",
      descricao: `Transferência ${m.outra}`,
      categoria: "",
      parceiro: "",
      origem: nome(m.conta),
      verba: "",
      area: "",
      valor: m.valor,
    })),
  );

  const chave = (l: { pagoEm: string | null; vencimento: string }) => l.pagoEm ?? l.vencimento;
  return [...linhas, ...movidas].sort((a, b) => chave(a).localeCompare(chave(b)));
}

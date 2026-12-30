import type { ColunasDoCentro } from "@/lib/centros";
import { dataCurta, somarMeses } from "@/lib/financeiro";
import type { Celula } from "@/lib/relatorio";
import type { criarClienteDoServidor } from "@/lib/supabase/server";

import { carregarOpcoes } from "../dados";
import type { TipoDeRelatorio } from "./tipos";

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
  id: string;
  area_id: string | null;
  acampamento_id: string | null;
  campanha_id: string | null;
  parcela: number | null;
  parcelas: number | null;
};

type Rateio = ColunasDoCentro & { lancamento_id: string };

/** Quanto cada centro de custo recebeu e gastou, no que foi pago no período. */
export async function totaisPorCentro(supabase: Cliente, inicio: string, fim: string) {
  const [linhas, { nomes }] = await Promise.all([
    todas<ColunasDoCentro & { tipo: "receita" | "despesa"; valor: number }>((de, ate) =>
      supabase
        .from("fin_por_centro")
        .select("tipo, area_id, acampamento_id, campanha_id, valor")
        .gte("quitado_em", inicio)
        .lt("quitado_em", fim)
        .order("lancamento_id")
        .order("valor")
        .range(de, ate),
    ),
    carregarOpcoes(),
  ]);
  const totais = new Map<string, { centro: string; receita: number; despesa: number }>();
  for (const l of linhas) {
    const id = l.area_id ?? l.acampamento_id ?? l.campanha_id ?? "";
    const total = totais.get(id) ?? { centro: (id && nomes.get(id)) || "Instituto", receita: 0, despesa: 0 };
    total[l.tipo] += l.valor;
    totais.set(id, total);
  }
  return [...totais.values()].sort((a, b) => a.centro.localeCompare(b.centro, "pt-BR"));
}

/**
 * O que foi pago ou recebido no mês, as transferências, e o que venceu no mês e
 * segue em aberto. Saída vai com valor negativo.
 */
export async function lancamentosDoMes(supabase: Cliente, inicio: string, fim: string) {
  const extrato = () => supabase.from("fin_extrato").select("*").order("vencimento").order("id");
  const [quitados, abertos, transferencias, { nomes }, rateios] = await Promise.all([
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
    todas<Rateio>((de, ate) =>
      supabase.from("fin_rateios").select("lancamento_id, area_id, acampamento_id, campanha_id").order("id").range(de, ate),
    ),
  ]);
  const nome = (id: string | null) => (id ? (nomes.get(id) ?? "") : "");

  const nomeDoCentro = (c: Partial<ColunasDoCentro>) =>
    nome(c.area_id ?? c.acampamento_id ?? c.campanha_id ?? null);
  const partesDe = new Map<string, string[]>();
  for (const r of rateios) {
    partesDe.set(r.lancamento_id, [...(partesDe.get(r.lancamento_id) ?? []), nomeDoCentro(r) || "Instituto"]);
  }

  const linhas = [...quitados, ...abertos].map((l) => ({
    pagoEm: l.quitado_em,
    vencimento: l.vencimento,
    tipo: l.tipo === "receita" ? "Receita" : "Despesa",
    descricao: l.parcelas ? `${l.descricao} (${l.parcela}/${l.parcelas})` : l.descricao,
    categoria: nome(l.categoria_id),
    parceiro: nome(l.parceiro_id),
    origem: nome(l.cartao_id ?? l.conta_id),
    verba: nome(l.verba_id),
    area: partesDe.get(l.id)?.join(" + ") ?? nomeDoCentro(l),
    valor: l.tipo === "receita" ? l.valor : -l.valor,
    contaId: l.cartao_id ?? l.conta_id,
    categoriaId: l.categoria_id as string | null,
    verbaId: l.verba_id,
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
      contaId: m.conta as string | null,
      categoriaId: null,
      verbaId: null,
    })),
  );

  const chave = (l: { pagoEm: string | null; vencimento: string }) => l.pagoEm ?? l.vencimento;
  return [...linhas, ...movidas].sort((a, b) => chave(a).localeCompare(chave(b)));
}

export type Filtros = { tipo?: string; conta?: string; categoria?: string; verba?: string };

export function filtrar<T extends { tipo: string; contaId: string | null; categoriaId: string | null; verbaId: string | null }>(
  linhas: T[],
  f: Filtros,
) {
  return linhas.filter(
    (l) =>
      (!f.tipo || l.tipo === f.tipo) &&
      (!f.conta || l.contaId === f.conta) &&
      (!f.categoria || l.categoriaId === f.categoria) &&
      (!f.verba || l.verbaId === f.verba),
  );
}

/** Soma por chave, mantendo a ordem em que cada uma aparece. */
function somar<T>(linhas: T[], chave: (l: T) => string, valor: (l: T) => number) {
  const somas = new Map<string, number>();
  for (const l of linhas) somas.set(chave(l), (somas.get(chave(l)) ?? 0) + valor(l));
  return somas;
}

const CABECALHO = ["Pago em", "Vencimento", "Tipo", "Descrição", "Categoria", "Fornecedor ou doador", "Conta ou cartão", "Verba", "Centro de custo", "Valor", "Situação"];

const emLinha = (l: Awaited<ReturnType<typeof lancamentosDoMes>>[number]): Celula[] => [
  l.pagoEm ? dataCurta(l.pagoEm) : "",
  dataCurta(l.vencimento),
  l.tipo,
  l.descricao,
  l.categoria,
  l.parceiro,
  l.origem,
  l.verba,
  l.area,
  l.valor,
  l.pagoEm ? "Quitado" : "Em aberto",
];

/** Monta o relatório do período: `meses` são os primeiros dias, em ordem. */
export async function montarRelatorio(
  supabase: Cliente,
  tipo: TipoDeRelatorio,
  meses: string[],
  filtros: Filtros,
): Promise<Celula[][]> {
  const inicio = meses[0];
  const fim = somarMeses(meses[meses.length - 1], 1);

  if (tipo === "resumo") {
    const porMes = await Promise.all(meses.map((m) => resumoDoMes(supabase, m)));
    const contas = new Map<string, CaixaDaConta>();
    for (const c of porMes.flatMap((m) => m.contas)) {
      const antes = contas.get(c.conta_id);
      contas.set(c.conta_id, {
        ...c,
        saldo_inicial: antes?.saldo_inicial ?? c.saldo_inicial,
        entradas: (antes?.entradas ?? 0) + c.entradas,
        saidas: (antes?.saidas ?? 0) + c.saidas,
      });
    }
    const categorias = somar(
      porMes.flatMap((m) => m.categorias),
      (c) => `${c.tipo === "receita" ? "Receita" : "Despesa"}|${c.categoria}`,
      (c) => c.total,
    );
    return [
      ["Conta", "Saldo inicial", "Entradas", "Saídas", "Saldo final"],
      ...[...contas.values()].map((c) => [c.nome, c.saldo_inicial, c.entradas, c.saidas, c.saldo_final]),
      [],
      ["Tipo", "Categoria", "Total"],
      ...[...categorias].map(([chave, total]) => [...chave.split("|"), total]),
    ];
  }

  if (tipo === "folha") {
    type Folha = {
      competencia: string;
      colaborador: { nome: string; funcao: string | null };
      lancamento: { valor: number; vencimento: string; pago_em: string | null; excluido_em: string | null } | null;
    };
    const folha = await todas<Folha>((de, ate) =>
      supabase
        .from("fin_folha")
        .select("competencia, colaborador:fin_colaboradores(nome, funcao), lancamento:fin_lancamentos(valor, vencimento, pago_em, excluido_em)")
        .gte("competencia", inicio)
        .lt("competencia", fim)
        .order("competencia")
        .order("colaborador_id")
        .range(de, ate),
    );
    return [
      ["Mês", "Colaborador", "Função", "Valor", "Vencimento", "Pago em"],
      ...folha.flatMap((f) =>
        f.lancamento && !f.lancamento.excluido_em
          ? [[
              f.competencia.slice(0, 7).split("-").reverse().join("/"),
              f.colaborador.nome,
              f.colaborador.funcao,
              f.lancamento.valor,
              dataCurta(f.lancamento.vencimento),
              f.lancamento.pago_em ? dataCurta(f.lancamento.pago_em) : "",
            ]]
          : [],
      ),
    ];
  }

  if (tipo === "centros") {
    const totais = await totaisPorCentro(supabase, inicio, fim);
    return [["Centro de custo", "Recebido no período", "Gasto no período"], ...totais.map((t) => [t.centro, t.receita, t.despesa])];
  }

  const todos = await lancamentosDoMes(supabase, inicio, fim);
  if (tipo === "lancamentos") return [CABECALHO, ...filtrar(todos, filtros).map(emLinha)];

  // os dois abaixo contam só o que foi pago ou recebido, sem transferências
  const quitados = todos.filter((l) => l.pagoEm && l.tipo !== "Transferência");

  if (tipo === "parceiros") {
    const somas = somar(
      quitados,
      (l) => `${l.tipo}|${l.parceiro || (l.tipo === "Receita" ? "Sem doador" : "Sem fornecedor")}`,
      (l) => Math.abs(l.valor),
    );
    return [["Tipo", "Fornecedor ou doador", "Total"], ...[...somas].sort().map(([chave, total]) => [...chave.split("|"), total])];
  }

  const comVerba = quitados.filter((l) => l.verba);
  const nomes = [...new Set(comVerba.map((l) => l.verba))].sort();
  const total = (verba: string, t: string) =>
    comVerba.filter((l) => l.verba === verba && l.tipo === t).reduce((s, l) => s + Math.abs(l.valor), 0);
  return [
    ["Verba", "Recebido no período", "Gasto no período"],
    ...nomes.map((n) => [n, total(n, "Receita"), total(n, "Despesa")]),
    [],
    CABECALHO,
    ...comVerba.sort((a, b) => a.verba.localeCompare(b.verba)).map(emLinha),
  ];
}

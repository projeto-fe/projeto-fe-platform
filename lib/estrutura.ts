import { criarClienteDoServidor } from "@/lib/supabase/server";

export type HorarioDaAtividade = {
  id: string;
  frequencia: "semanal" | "mensal_dia_fixo" | "mensal_ordinal";
  dia_semana: number | null;
  dia_do_mes: number | null;
  semana_do_mes: number | null;
  hora_inicio: string;
  hora_fim: string;
  local: string | null;
};

export type NoDaEstrutura = {
  id: string;
  nome: string;
  parent_id: string | null;
  tipo: "area" | "atividade";
  descricao_horario: string | null;
  ativo: boolean;
  filhos: NoDaEstrutura[];
  inscritos: number;
  /** Ids das crianças ativas inscritas direto neste nó. */
  criancas: string[];
  membros: { usuario_id: string; nome: string; papel: "coordenador" | "voluntario" }[];
  /** Cronograma recorrente. Só populado em nó do tipo atividade. */
  horarios: HorarioDaAtividade[];
  /** Já teve chamada feita. Excluir de vez apagaria a presença junto (Spec 0005). */
  temHistoricoDePresenca: boolean;
};

/**
 * Monta a árvore de áreas com membros e contagem de inscritos.
 *
 * São quatro consultas em vez de uma por nó: na escala deste projeto
 * (dezenas de áreas) isso é mais simples de ler e mais rápido do que
 * qualquer alternativa esperta.
 */
export async function carregarEstrutura(): Promise<NoDaEstrutura[]> {
  const supabase = await criarClienteDoServidor();

  const [areas, vinculos, pessoas, inscricoes, horarios, chamadas] = await Promise.all([
    // Ativas primeiro, desativada afunda pro fim da lista dos irmãos dela,
    // sempre visível com a etiqueta e o "Reativar" ali do lado — sem tela
    // separada nem alternância pra achar de novo.
    supabase
      .from("areas")
      .select("id, nome, parent_id, tipo, descricao_horario, ativo")
      .order("ativo", { ascending: false })
      .order("nome"),
    supabase.from("area_membros").select("usuario_id, area_id, papel"),
    supabase.from("perfis").select("id, nome").eq("ativo", true),
    supabase
      .from("crianca_atividades")
      .select("atividade_id, crianca_id, criancas!inner(ativo)")
      .eq("criancas.ativo", true),
    supabase
      .from("atividade_horarios")
      .select("id, atividade_id, frequencia, dia_semana, dia_do_mes, semana_do_mes, hora_inicio, hora_fim, local")
      .eq("ativo", true),
    supabase.from("chamadas").select("atividade_id"),
  ]);

  const nomePorPessoa = new Map((pessoas.data ?? []).map((p) => [p.id, p.nome]));

  const criancasPorAtividade = new Map<string, string[]>();
  for (const inscricao of inscricoes.data ?? []) {
    const lista = criancasPorAtividade.get(inscricao.atividade_id) ?? [];
    lista.push(inscricao.crianca_id);
    criancasPorAtividade.set(inscricao.atividade_id, lista);
  }

  const porArea = new Map<string, NoDaEstrutura["membros"]>();
  for (const vinculo of vinculos.data ?? []) {
    const lista = porArea.get(vinculo.area_id) ?? [];
    lista.push({
      usuario_id: vinculo.usuario_id,
      nome: nomePorPessoa.get(vinculo.usuario_id) ?? "Pessoa removida",
      papel: vinculo.papel,
    });
    porArea.set(vinculo.area_id, lista);
  }

  const horariosPorAtividade = new Map<string, HorarioDaAtividade[]>();
  for (const horario of horarios.data ?? []) {
    const lista = horariosPorAtividade.get(horario.atividade_id) ?? [];
    lista.push(horario);
    horariosPorAtividade.set(horario.atividade_id, lista);
  }

  const atividadesComChamada = new Set((chamadas.data ?? []).map((c) => c.atividade_id));

  const nos = new Map<string, NoDaEstrutura>();
  for (const area of areas.data ?? []) {
    nos.set(area.id, {
      ...area,
      filhos: [],
      inscritos: criancasPorAtividade.get(area.id)?.length ?? 0,
      criancas: criancasPorAtividade.get(area.id) ?? [],
      // coordenador primeiro, depois ordem alfabética
      membros: (porArea.get(area.id) ?? []).sort((a, b) =>
        a.papel === b.papel ? a.nome.localeCompare(b.nome) : a.papel === "coordenador" ? -1 : 1,
      ),
      horarios: horariosPorAtividade.get(area.id) ?? [],
      temHistoricoDePresenca: atividadesComChamada.has(area.id),
    });
  }

  const raizes: NoDaEstrutura[] = [];
  for (const no of nos.values()) {
    if (no.parent_id) nos.get(no.parent_id)?.filhos.push(no);
    else raizes.push(no);
  }

  return raizes;
}

/**
 * Só as folhas ATIVAS onde uma criança pode se inscrever. `carregarEstrutura`
 * traz também as desativadas (pra árvore mostrar e reativar), então quem usa
 * a lista pra um seletor de "escolher atividade" filtra aqui.
 */
export function listarAtividades(raizes: NoDaEstrutura[]) {
  const achadas: { id: string; nome: string; area: string }[] = [];

  function andar(no: NoDaEstrutura, nomeDaArea: string) {
    if (!no.ativo) return;
    if (no.tipo === "atividade") achadas.push({ id: no.id, nome: no.nome, area: nomeDaArea });
    for (const filho of no.filhos) andar(filho, no.tipo === "area" ? no.nome : nomeDaArea);
  }

  for (const raiz of raizes) andar(raiz, raiz.nome);
  return achadas;
}

/** As áreas onde uma atividade pode entrar: a estrutura tem só dois níveis. */
export function listarAreasPrincipais(raizes: NoDaEstrutura[]) {
  return raizes.filter((no) => no.tipo === "area" && no.ativo).map(({ id, nome }) => ({ id, nome }));
}

/** Acha um nó pelo id e devolve também o caminho de ancestrais (raiz primeiro). */
export function encontrarNo(
  raizes: NoDaEstrutura[],
  id: string,
): { no: NoDaEstrutura; caminho: NoDaEstrutura[] } | null {
  function andar(nos: NoDaEstrutura[], caminho: NoDaEstrutura[]): { no: NoDaEstrutura; caminho: NoDaEstrutura[] } | null {
    for (const no of nos) {
      if (no.id === id) return { no, caminho };
      const achado = andar(no.filhos, [...caminho, no]);
      if (achado) return achado;
    }
    return null;
  }
  return andar(raizes, []);
}

/**
 * Totais de um nó somando tudo que está dentro dele. Criança em duas
 * atividades da mesma área conta uma vez só; o mesmo vale para a equipe.
 * Nó desativado dentro do ramo não entra na conta.
 */
export function resumirRamo(no: NoDaEstrutura) {
  const criancas = new Set<string>();
  const pessoas = new Set<string>();
  let atividades = 0;
  let subareas = 0;

  function andar(atual: NoDaEstrutura) {
    for (const id of atual.criancas) criancas.add(id);
    for (const membro of atual.membros) pessoas.add(membro.usuario_id);
    for (const filho of atual.filhos) {
      if (!filho.ativo) continue;
      if (filho.tipo === "atividade") atividades++;
      else subareas++;
      andar(filho);
    }
  }
  andar(no);

  return { atividades, subareas, criancas: criancas.size, pessoas: pessoas.size };
}

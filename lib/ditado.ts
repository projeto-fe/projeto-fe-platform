/**
 * Entende o ditado por regras, no próprio aparelho, sem modelo de linguagem
 * (ADR 0017). A regra é errar para menos: nome ou motivo em dúvida fica em
 * branco, e a pessoa confere tudo antes de gravar.
 */

type Crianca = { id: string; nome: string; apelido?: string | null };

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const separar = (texto: string) => normalizar(texto).match(/[a-z0-9]+/g) ?? [];

const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);
const LIGACOES = new Set(["o", "a", "os", "as", "no", "na", "nos", "nas", "em", "um", "uma"]);

type Nome = { tipo: "nome"; ids: string[]; falado: string; antes: string[] };
type Verbo<C> = { tipo: "verbo"; chave: C; unilateral: boolean; antes: string[] };
type Item<C> = Nome | Verbo<C>;

/** Quantas palavras, a partir de `i`, são este nome. Zero se não for. */
function casar(palavras: string[], i: number, nome: string) {
  const partes = separar(nome).filter((p) => !PARTICULAS.has(p));
  if (partes[0] !== palavras[i]) return 0;

  let fim = i + 1;
  let parte = 1;
  for (let j = fim; j < palavras.length; j++) {
    if (PARTICULAS.has(palavras[j]) && palavras[j] !== "e") continue;
    const achada = partes.indexOf(palavras[j], parte);
    if (achada < 0) break;
    parte = achada + 1;
    fim = j + 1;
  }

  return fim - i;
}

/**
 * Nome começa sempre pelo primeiro nome. Quanto mais partes casam, mais
 * específico: "Maria Alves" ganha de "Maria". Empate é dúvida.
 */
function acharNome(palavras: string[], i: number, criancas: Crianca[]) {
  let tamanho = 0;
  let ids: string[] = [];

  for (const crianca of criancas) {
    // O apelido vale como outro nome da mesma criança; conta o que casar mais.
    const casado = Math.max(
      casar(palavras, i, crianca.nome),
      crianca.apelido ? casar(palavras, i, crianca.apelido) : 0,
    );
    if (!casado) continue;

    if (casado > tamanho) [tamanho, ids] = [casado, [crianca.id]];
    else if (casado === tamanho) ids.push(crianca.id);
  }

  return { tamanho, ids };
}

type Detector<C> = (
  palavras: string[],
  i: number,
) => { chave: C; tamanho: number; unilateral?: boolean } | null;

function ler<C>(palavras: string[], criancas: Crianca[], verbo: Detector<C>): Item<C>[] {
  const itens: Item<C>[] = [];
  let antes: string[] = [];

  for (let i = 0; i < palavras.length; ) {
    const nome = acharNome(palavras, i, criancas);
    const acao = nome.tamanho ? null : verbo(palavras, i);

    if (nome.tamanho) {
      const falado = palavras.slice(i, i + nome.tamanho).join(" ");
      itens.push({ tipo: "nome", ids: nome.ids, falado, antes });
    } else if (acao) {
      itens.push({ tipo: "verbo", chave: acao.chave, unilateral: !!acao.unilateral, antes });
    } else {
      antes.push(palavras[i]);
      i += 1;
      continue;
    }

    antes = [];
    i += nome.tamanho || acao!.tamanho;
  }

  return itens;
}

type Grupo<C> = { chave: C | null; nomes: Nome[] };

/**
 * Liga cada nome à ação certa. O sujeito costuma vir antes ("João brigou"),
 * mas também depois ("chegaram Ana e Pedro"). `deFora` é quem só sofreu uma
 * ação de um lado: apanhou ou foi ajudado.
 */
function agrupar<C>(itens: Item<C>[]) {
  const grupos: Grupo<C>[] = [];
  const deFora: Nome[] = [];
  let soltos: Nome[] = [];
  let aberto: Grupo<C> | null = null;
  let acao: { unilateral: boolean; temSujeito: boolean } | null = null;
  let alvos = 0;

  itens.forEach((item, indice) => {
    const haNomesDepois = itens.slice(indice + 1).some((i) => i.tipo === "nome");
    const meio = item.antes.filter((p) => !LIGACOES.has(p));

    if (item.tipo === "nome") {
      const comoAlvo = item.antes.some((p) => ["no", "na", "nos", "nas", "em"].includes(p));
      const emSeguida = meio.length === 0 || (alvos > 0 && meio.join() === "e");

      if (acao?.unilateral && soltos.length === 0 && emSeguida && (acao.temSujeito || comoAlvo)) {
        deFora.push(item);
        alvos += 1;
        return;
      }

      acao = null;
      if (meio.at(-1) === "com" && grupos.length > 0 && soltos.length === 0) aberto = grupos.at(-1)!;
      (aberto ? aberto.nomes : soltos).push(item);
      return;
    }

    // "bateu no Pedro e o Lucas faltou": o último não era alvo, era sujeito.
    if (alvos > 1 && !haNomesDepois) soltos.push(deFora.pop()!);
    alvos = 0;

    const anterior = grupos.at(-1);
    const temSujeito = soltos.length > 0 || (aberto?.nomes.length ?? 0) > 0;

    // "ajudou a organizar" bate duas vezes no mesmo motivo: é uma ação só.
    if (!(anterior && anterior.chave === item.chave && soltos.length === 0 && meio.length < 2)) {
      let nomes: Nome[] = [];
      let esperando = false;

      if (soltos.length > 0) nomes = soltos;
      else if (aberto && aberto.nomes.length > 1 && !haNomesDepois) nomes = [aberto.nomes.pop()!];
      else if (!haNomesDepois && anterior && /^(e|tambem|depois)$/.test(meio.at(-1) ?? "")) {
        nomes = [...anterior.nomes];
      } else esperando = true;

      grupos.push({ chave: item.chave, nomes });
      aberto = esperando ? grupos.at(-1)! : null;
      soltos = [];
    }

    acao = { unilateral: item.unilateral, temSujeito };
  });

  if (soltos.length > 0) {
    if (grupos.length > 0) grupos.at(-1)!.nomes.push(...soltos);
    else grupos.push({ chave: null, nomes: soltos });
  }

  return { grupos, deFora };
}

const certos = (nomes: Nome[]) => nomes.filter((n) => n.ids.length === 1).map((n) => n.ids[0]);
const emDuvida = (itens: Item<unknown>[]) => [
  ...new Set(
    itens.flatMap((i) => (i.tipo === "nome" && i.ids.length > 1 ? [i.falado] : [])),
  ),
];

/* -------------------------------------------------------------------------- */
/* Pontos                                                                     */
/* -------------------------------------------------------------------------- */

export type BlocoDitado = { criancaIds: string[]; motivoId: string | null };

type Motivo = { id: string; rotulo: string };

/** O que se fala, e que rótulo do catálogo costuma querer dizer a mesma coisa. */
const CONCEITOS: { fala: RegExp; rotulo: RegExp }[] = [
  { fala: /^(organiz|arrum|guard|limp|recolh)/, rotulo: /organiz|arrum|limp/ },
  { fala: /^(palavrao|xing)/, rotulo: /linguagem|palavr/ },
  {
    fala: /^(brig|discut|bateu|bater|batendo|agred|empurr|chut|mord|desrespeit|ofend|zomb|zoou|xing)/,
    rotulo: /brig|desrespeit|agress|violen/,
  },
  { fala: /^particip/, rotulo: /particip/ },
  { fala: /^ajud/, rotulo: /ajud.*(coleg|amig)|^ajud\w*$/ },
];

const DE_UM_LADO = /^(bateu|bater|batendo|agred|empurr|chut|mord|ofend|zomb|zoou|xing|ajud|desrespeit)/;
/** Ação negada: os nomes ficam presos a ela e saem junto. */
const NEGADA = "negada";
const GENERICAS = new Set(["colega", "atividade", "espaco", "com", "boa", "bom", "um", "uma"]);

function detectorDeMotivo(motivos: Motivo[]): Detector<string | null> {
  return (palavras, i) => {
    const palavra = palavras[i];
    // "não brigou" não é uma briga.
    const negado = palavras.slice(Math.max(0, i - 2), i).includes("nao");
    // Em "ajudou a arrumar", quem decide o motivo é o "arrumar".
    if (palavra.startsWith("ajud") && palavras.slice(i + 1, i + 4).some((p) => CONCEITOS[0].fala.test(p))) {
      return null;
    }

    const conceitos = CONCEITOS.filter((c) => c.fala.test(palavra));
    let candidatos: Motivo[] = [];
    for (const conceito of conceitos) {
      candidatos = motivos.filter((m) => conceito.rotulo.test(normalizar(m.rotulo)));
      if (candidatos.length > 0) break;
    }

    // Motivo criado pela coordenação: casa pelas palavras do próprio rótulo.
    const doRotulo = (lista: Motivo[]) =>
      lista.filter((m) =>
        separar(m.rotulo).some(
          (p) => !GENERICAS.has(p) && p.length >= 4 && palavra.startsWith(p.slice(0, 5)),
        ),
      );
    if (candidatos.length === 0) candidatos = doRotulo(motivos);
    else if (candidatos.length > 1) candidatos = doRotulo(candidatos);

    if (candidatos.length === 0 && conceitos.length === 0) return null;
    if (negado) return { chave: NEGADA, tamanho: 1 };

    return {
      chave: candidatos.length === 1 ? candidatos[0].id : null,
      tamanho: 1,
      unilateral: DE_UM_LADO.test(palavra),
    };
  };
}

export type SugestaoDeLancamento = {
  blocos: BlocoDitado[];
  atividadeId: string | null;
  /** Nomes falados que servem para mais de uma criança. */
  naoIdentificados: string[];
  /** Citadas, mas que só sofreram a ação. */
  deFora: string[];
};

export function entenderLancamento(
  texto: string,
  contexto: {
    criancas: { id: string; nome_completo: string; apelido?: string | null }[];
    motivos: Motivo[];
    atividades: { id: string; nome: string }[];
  },
): SugestaoDeLancamento {
  const palavras = separar(texto);
  const criancas = contexto.criancas.map((c) => ({
    id: c.id,
    nome: c.nome_completo,
    apelido: c.apelido,
  }));
  const itens = ler(palavras, criancas, detectorDeMotivo(contexto.motivos));
  const { grupos, deFora } = agrupar(itens);

  const blocos: BlocoDitado[] = [];
  for (const grupo of grupos) {
    if (grupo.chave === NEGADA) continue;
    const ids = certos(grupo.nomes);
    const igual = grupo.chave && blocos.find((b) => b.motivoId === grupo.chave);
    if (igual) igual.criancaIds = [...new Set([...igual.criancaIds, ...ids])];
    else if (ids.length > 0 || grupo.chave) {
      blocos.push({ criancaIds: [...new Set(ids)], motivoId: grupo.chave });
    }
  }

  const frase = ` ${palavras.join(" ")} `;
  const atividades = contexto.atividades.filter((a) => frase.includes(` ${separar(a.nome).join(" ")} `));

  return {
    blocos,
    atividadeId: atividades.length === 1 ? atividades[0].id : null,
    naoIdentificados: emDuvida(itens),
    deFora: [...new Set(certos(deFora))],
  };
}

/* -------------------------------------------------------------------------- */
/* Chamada                                                                    */
/* -------------------------------------------------------------------------- */

export type StatusDePresenca = "presente" | "falta" | "falta_justificada";

export type PresencaDitada = { criancaId: string; status: StatusDePresenca };

const detectorDeStatus: Detector<StatusDePresenca> = (palavras, i) => {
  const palavra = palavras[i];
  if (palavra === "nao" && /^(veio|vieram|vem|chegou|chegaram|compareceu|apareceu)/.test(palavras[i + 1] ?? "")) {
    return { chave: "falta", tamanho: 2 };
  }
  if (/^falt/.test(palavra)) return { chave: "falta", tamanho: 1 };
  if (/^(chegou|chegaram|veio|vieram|presente|compareceu|compareceram)/.test(palavra)) {
    return { chave: "presente", tamanho: 1 };
  }
  return null;
};

const TODOS = "*";

export function entenderChamada(texto: string, criancas: Crianca[]) {
  const palavras = separar(texto);
  // "todos" e "o resto" entram na frase como se fossem um nome.
  const comTodos = [...criancas, { id: TODOS, nome: "todos" }, { id: TODOS, nome: "resto" }];
  const corte = palavras.findIndex((p) => ["menos", "exceto", "tirando"].includes(p));

  const principal = corte < 0 ? palavras : palavras.slice(0, corte);
  const itens = ler(
    principal.map((p) => (p === "mundo" ? "todos" : p)).filter((p, i, t) => !(p === "todo" && t[i + 1] === "todos")),
    comTodos,
    detectorDeStatus,
  );
  const justificada = /\b(justific|avisou|doente|atestado)/.test(palavras.join(" "));
  const statusFinal = (s: StatusDePresenca) => (s === "falta" && justificada ? "falta_justificada" : s);

  const porCrianca = new Map<string, StatusDePresenca>();
  for (const grupo of agrupar(itens).grupos) {
    if (!grupo.chave) continue;
    for (const id of certos(grupo.nomes)) porCrianca.set(id, statusFinal(grupo.chave));
  }

  const geral = porCrianca.get(TODOS);
  porCrianca.delete(TODOS);

  if (geral) {
    const excecoes = corte < 0 ? [] : certos(ler(palavras.slice(corte), criancas, detectorDeStatus).filter((i) => i.tipo === "nome"));
    for (const id of excecoes) porCrianca.set(id, geral === "presente" ? "falta" : "presente");
    for (const { id } of criancas) if (!porCrianca.has(id)) porCrianca.set(id, geral);
  }

  return {
    presencas: [...porCrianca].map(([criancaId, status]) => ({ criancaId, status })),
    naoIdentificados: emDuvida(itens),
  };
}

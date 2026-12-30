/** Leitura do extrato do banco (OFX ou CSV) e conferência com o que já existe. */

import { lerValor } from "./financeiro";

export type Movimento = {
  /** Identifica a linha do extrato, e se repete se o arquivo for enviado de novo. */
  chave: string;
  data: string;
  /** Centavos; negativo é saída. */
  valor: number;
  descricao: string;
};

type Linha = Omit<Movimento, "chave"> & { id?: string };

/** Banco brasileiro costuma gravar em Windows-1252. */
export function decodificar(bytes: ArrayBuffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function lerQuantia(texto: string): number | null {
  let limpo = texto.replace(/R\$|\s|\+/g, "").toUpperCase();
  const debito = limpo.endsWith("D");
  limpo = limpo.replace(/[CD]$/, "");
  // "-12.34" tem ponto decimal; "1.234,56" tem ponto de milhar
  const valor = /^-?\d+(\.\d{1,2})?$/.test(limpo) ? Math.round(Number(limpo) * 100) : lerValor(limpo);
  return valor === null ? null : debito ? -Math.abs(valor) : valor;
}

export function lerData(texto: string): string | null {
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})/.exec(texto);
  const iso = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(texto);
  const [ano, mes, dia] = br
    ? [br[3].length === 2 ? `20${br[3]}` : br[3], br[2].padStart(2, "0"), br[1].padStart(2, "0")]
    : iso
      ? [iso[1], iso[2], iso[3]]
      : [];
  if (!ano) return null;
  const data = `${ano}-${mes}-${dia}`;
  const conferida = new Date(`${data}T00:00:00Z`);
  return !Number.isNaN(conferida.getTime()) && conferida.toISOString().startsWith(data) ? data : null;
}

function lerOfx(texto: string): Linha[] {
  return texto
    .split(/<STMTTRN>/i)
    .slice(1)
    .flatMap((bloco) => {
      const trecho = bloco.split(/<\/STMTTRN>/i)[0];
      // no OFX antigo as marcas não fecham: o valor vai até a próxima marca ou linha
      const campo = (nome: string) =>
        (new RegExp(`<${nome}>([^<\\r\\n]*)`, "i").exec(trecho)?.[1] ?? "")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&")
          .trim();
      const data = lerData(campo("DTPOSTED"));
      const valor = lerQuantia(campo("TRNAMT").replace(",", "."));
      if (!data || !valor) return [];
      return [{ data, valor, descricao: campo("MEMO") || campo("NAME") || "Sem descrição", id: campo("FITID") }];
    });
}

export function separar(linha: string, separador: string) {
  const celulas: string[] = [];
  let atual = "";
  let entreAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (entreAspas && c === '"' && linha[i + 1] === '"') atual += linha[++i];
    else if (c === '"') entreAspas = !entreAspas;
    else if (c === separador && !entreAspas) {
      celulas.push(atual.trim());
      atual = "";
    } else atual += c;
  }
  return [...celulas, atual.trim()];
}

export const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function lerCsv(texto: string): Linha[] {
  const linhas = texto.split(/\r?\n/);
  // bancos põem linhas de título antes do cabeçalho
  for (let i = 0; i < linhas.length; i++) {
    const separador = linhas[i].includes(";") ? ";" : ",";
    const titulos = separar(linhas[i], separador).map(semAcento);
    const coluna = (padrao: RegExp) => titulos.findIndex((t) => padrao.test(t));
    const data = coluna(/^data/);
    const valor = coluna(/^valor/);
    const descricao = coluna(/^(descri|historico|lancamento|titulo|title|memo)/);
    if (data < 0 || valor < 0 || descricao < 0) continue;
    const id = coluna(/^(identificador|documento|id$)/);

    return linhas.slice(i + 1).flatMap((linha) => {
      const c = separar(linha, separador);
      const dia = lerData(c[data] ?? "");
      const quantia = lerQuantia(c[valor] ?? "");
      const texto = c[descricao] || "Sem descrição";
      if (!dia || !quantia || /^saldo\b/.test(semAcento(texto))) return [];
      return [{ data: dia, valor: quantia, descricao: texto, id: id < 0 ? undefined : c[id] }];
    });
  }
  return [];
}

export function lerExtrato(texto: string): Movimento[] {
  const linhas = /<OFX>|<STMTTRN>/i.test(texto) ? lerOfx(texto) : lerCsv(texto.replace(/^\uFEFF/, ""));
  const vistas = new Map<string, number>();
  return linhas.map(({ id, ...m }) => {
    // há banco que repete o identificador, e duas tarifas iguais no dia são duas
    const base = `${m.data}|${m.valor}|${(id || m.descricao).slice(0, 200)}`;
    const vez = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, vez);
    return { ...m, descricao: m.descricao.slice(0, 160), chave: `${base}|${vez}` };
  });
}

/** Algo que já está no sistema e pode ser esta mesma movimentação. */
export type Existente = {
  /** Só de lançamento em aberto, que pode receber a baixa. */
  id?: string;
  /** Centavos; negativo é saída. */
  valor: number;
  data: string;
  descricao: string;
};

export type Situacao =
  | { tipo: "importado" }
  | { tipo: "baixa"; id: string; descricao: string }
  | { tipo: "registrado"; descricao: string }
  | { tipo: "novo" };

const distancia = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/**
 * Para não lançar duas vezes: cada registro do sistema explica no máximo uma
 * linha do extrato, o de data mais próxima primeiro.
 */
export function conferir(
  movimentos: Movimento[],
  importadas: Set<string>,
  emAberto: Existente[],
  registrados: Existente[],
): Situacao[] {
  const usados = new Set<Existente>();
  const achar = (lista: Existente[], m: Movimento, dias: number) => {
    const achado = lista
      .filter((e) => !usados.has(e) && e.valor === m.valor && distancia(e.data, m.data) <= dias)
      .sort((a, b) => distancia(a.data, m.data) - distancia(b.data, m.data))[0];
    if (achado) usados.add(achado);
    return achado;
  };

  return movimentos.map((m) => {
    if (importadas.has(m.chave)) return { tipo: "importado" };
    const pago = achar(registrados, m, 3);
    if (pago) return { tipo: "registrado", descricao: pago.descricao };
    const aberto = achar(emAberto, m, 10);
    if (aberto?.id) return { tipo: "baixa", id: aberto.id, descricao: aberto.descricao };
    return { tipo: "novo" };
  });
}

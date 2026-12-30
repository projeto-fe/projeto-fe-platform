/** Leitura de uma planilha (CSV) exportada de outro sistema financeiro. */

import { lerData, lerQuantia, semAcento, separar } from "./extrato";

export const CAMPOS = [
  { campo: "data", rotulo: "Data ou vencimento", padrao: /^(data$|data d[oe] (lanc|venc|comp)|vencimento|competencia)/, obrigatorio: true },
  { campo: "descricao", rotulo: "Descrição", padrao: /^(descri|historico|titulo|lancamento|memo)/, obrigatorio: true },
  { campo: "valor", rotulo: "Valor", padrao: /^valor/, obrigatorio: true },
  { campo: "tipo", rotulo: "Receita ou despesa", padrao: /^(tipo|natureza)/, obrigatorio: false },
  { campo: "categoria", rotulo: "Categoria", padrao: /^(categoria|plano de contas|classificacao)/, obrigatorio: false },
  { campo: "parceiro", rotulo: "Fornecedor ou doador", padrao: /^(fornecedor|doador|cliente|parceiro|favorecido|pessoa|contato)/, obrigatorio: false },
  { campo: "conta", rotulo: "Conta", padrao: /^(conta|banco|caixa)/, obrigatorio: false },
  { campo: "pagoEm", rotulo: "Data do pagamento", padrao: /^(pago em|recebido em|data d[eo] (pagamento|pgto|baixa|recebimento)|data pagamento|pagamento|baixa)/, obrigatorio: false },
  { campo: "situacao", rotulo: "Situação", padrao: /^(situacao|status|pago)/, obrigatorio: false },
] as const;

export type Campo = (typeof CAMPOS)[number]["campo"];
/** Posição da coluna de cada campo; -1 quando a planilha não tem. */
export type Colunas = Record<Campo, number>;

export type Planilha = { titulos: string[]; linhas: string[][] };

export function lerPlanilha(texto: string): Planilha | null {
  const linhas = texto.replace(/^\uFEFF/, "").split(/\r?\n/);
  const inicio = linhas.findIndex((l) => l.trim());
  if (inicio < 0) return null;
  const separador = [";", "\t", ","].find((s) => linhas[inicio].includes(s));
  if (!separador) return null;
  return {
    titulos: separar(linhas[inicio], separador),
    linhas: linhas.slice(inicio + 1).filter((l) => l.trim()).map((l) => separar(l, separador)),
  };
}

export function sugerirColunas(titulos: string[]): Colunas {
  const limpos = titulos.map((t) => semAcento(t).trim());
  const usadas = new Set<number>();
  return Object.fromEntries(
    CAMPOS.map(({ campo, padrao }) => {
      const i = limpos.findIndex((t, n) => !usadas.has(n) && padrao.test(t));
      if (i >= 0) usadas.add(i);
      return [campo, i];
    }),
  ) as Colunas;
}

export type Padroes = {
  /** O que é um valor positivo quando a planilha não diz o tipo. */
  tipo: "sinal" | "receita" | "despesa";
  /** Vale quando não há data de pagamento nem situação. */
  quitado: boolean;
};

export type LinhaDaPlanilha = {
  /** Se repete se a planilha for enviada de novo. */
  chave: string;
  tipo: "receita" | "despesa";
  descricao: string;
  /** Centavos, sempre positivo. */
  valor: number;
  data: string;
  pagoEm: string | null;
  categoria: string;
  parceiro: string | null;
  conta: string | null;
};

export type LinhaRecusada = { numero: number; motivo: string };

function lerTipo(texto: string, valor: number, padrao: Padroes["tipo"]) {
  const t = semAcento(texto);
  if (/^(rec|entrada|credito|c$)/.test(t)) return "receita";
  if (/^(desp|saida|debito|d$|pagar|a pagar)/.test(t)) return "despesa";
  if (valor < 0) return "despesa";
  return padrao === "despesa" ? "despesa" : "receita";
}

export function converter(planilha: Planilha, colunas: Colunas, padroes: Padroes) {
  const linhas: LinhaDaPlanilha[] = [];
  const recusadas: LinhaRecusada[] = [];
  const vistas = new Map<string, number>();

  planilha.linhas.forEach((celulas, i) => {
    const de = (campo: Campo) => (colunas[campo] < 0 ? "" : (celulas[colunas[campo]] ?? "").trim());
    const recusar = (motivo: string) => recusadas.push({ numero: i + 2, motivo });

    const data = lerData(de("data"));
    const valor = lerQuantia(de("valor"));
    const descricao = de("descricao").slice(0, 160);
    if (!data) return recusar("sem data");
    if (!valor) return recusar("sem valor");
    if (!descricao) return recusar("sem descrição");

    const tipo = lerTipo(de("tipo"), valor, padroes.tipo);
    const situacao = semAcento(de("situacao"));
    const pagoEm =
      lerData(de("pagoEm")) ??
      (colunas.situacao >= 0
        ? /^(pago|paga|recebid|quitad|liquidad|baixad|sim)/.test(situacao)
          ? data
          : null
        : colunas.pagoEm >= 0 || !padroes.quitado
          ? null
          : data);

    const base = `planilha|${data}|${tipo}|${Math.abs(valor)}|${semAcento(descricao).slice(0, 100)}`;
    const vez = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, vez);
    linhas.push({
      chave: `${base}|${vez}`,
      tipo,
      descricao,
      valor: Math.abs(valor),
      data,
      pagoEm,
      categoria: de("categoria").slice(0, 120) || "Importado",
      parceiro: de("parceiro").slice(0, 120) || null,
      conta: de("conta") || null,
    });
  });

  return { linhas, recusadas };
}

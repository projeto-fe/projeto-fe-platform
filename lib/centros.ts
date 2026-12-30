/**
 * Centro de custo: área ou atividade, acampamento ou campanha. Nas telas vai
 * como "tipo:id"; no banco, uma coluna para cada tipo. Vazio é o instituto.
 */

const COLUNAS = { area: "area_id", acampamento: "acampamento_id", campanha: "campanha_id" } as const;

type Tipo = keyof typeof COLUNAS;

export type ColunasDoCentro = Record<(typeof COLUNAS)[Tipo], string | null>;

export const FORMATO_DO_CENTRO = /^(area|acampamento|campanha):[0-9a-f-]{36}$/;

export function colunasDoCentro(chave: string | null): ColunasDoCentro {
  const colunas: ColunasDoCentro = { area_id: null, acampamento_id: null, campanha_id: null };
  if (chave) {
    const [tipo, id] = chave.split(":");
    colunas[COLUNAS[tipo as Tipo]] = id;
  }
  return colunas;
}

export function chaveDoCentro(linha: Partial<ColunasDoCentro>): string {
  for (const [tipo, coluna] of Object.entries(COLUNAS)) {
    if (linha[coluna]) return `${tipo}:${linha[coluna]}`;
  }
  return "";
}

/** Reparte `total` na mesma proporção das partes, sem perder centavo. */
export function repartirNaProporcao(partes: number[], total: number): number[] {
  const soma = BigInt(partes.reduce((s, p) => s + p, 0));
  const base = partes.map((p) => Number((BigInt(total) * BigInt(p)) / soma));
  let sobra = total - base.reduce((s, p) => s + p, 0);
  return base.map((p) => (sobra-- > 0 ? p + 1 : p));
}

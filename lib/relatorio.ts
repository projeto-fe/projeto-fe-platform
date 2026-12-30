/** Funções puras dos relatórios do contador e do envio de extrato. */

const TIPOS_DE_EXTRATO: Record<string, string> = {
  pdf: "application/pdf",
  ofx: "application/x-ofx",
  csv: "text/csv",
  txt: "text/plain",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const ACEITOS_NO_EXTRATO = Object.keys(TIPOS_DE_EXTRATO)
  .map((e) => `.${e}`)
  .join(",");

// Abaixo do teto de 4,5 MB de uma requisição na Vercel (ver next.config.ts).
export const TAMANHO_MAXIMO_DO_EXTRATO = 4 * 1024 * 1024;

/**
 * Pela extensão, e não pelo tipo que o navegador informa: para OFX ele vem
 * vazio ou errado conforme o computador.
 */
export function tipoDoExtrato(nome: string): string | null {
  return TIPOS_DE_EXTRATO[nome.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

/** Texto sai como texto; número é dinheiro em centavos. */
export type Celula = string | number | null | undefined;

function celula(valor: Celula) {
  if (valor == null) return "";
  if (typeof valor === "number") return (valor / 100).toFixed(2).replace(".", ",");
  // texto começando com = + - @ viraria fórmula na planilha
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[;"\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** CSV que o Excel em português abre direito: ponto e vírgula e marca de UTF-8. */
export function paraCsv(linhas: Celula[][]) {
  return "\uFEFF" + linhas.map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
}

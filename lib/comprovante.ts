const TIPOS: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const ACEITOS_NO_COMPROVANTE = Object.keys(TIPOS)
  .map((e) => `.${e}`)
  .join(",");

// Abaixo do teto de 4,5 MB de uma requisição na Vercel (ver next.config.ts).
export const TAMANHO_MAXIMO_DO_COMPROVANTE = 4 * 1024 * 1024;

/** Pela extensão: o tipo que o navegador informa não é confiável. */
export function tipoDoComprovante(nome: string): string | null {
  return TIPOS[nome.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

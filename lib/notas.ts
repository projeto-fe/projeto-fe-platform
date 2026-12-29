/** Nota de 0 a 10 guardada em décimos inteiros. */
export function lerNota(texto: string): number | null {
  const limpo = texto.trim();
  if (!/^\d{1,2}([.,]\d)?$/.test(limpo)) return null;
  const decimos = Math.round(Number(limpo.replace(",", ".")) * 10);
  return decimos <= 100 ? decimos : null;
}

export function formatarNota(decimos: number) {
  return (decimos / 10).toFixed(1).replace(".", ",");
}

export const MATERIAS = [
  "Português",
  "Matemática",
  "Ciências",
  "História",
  "Geografia",
  "Inglês",
  "Arte",
  "Educação Física",
  "Redação",
  "Espanhol",
  "Ensino Religioso",
  "Biologia",
  "Física",
  "Química",
  "Filosofia",
  "Sociologia",
];

export type LinhaDeNota = { ano: number; bimestre: number; materia: string; nota: number };

/** Junta as linhas (já ordenadas pelo banco) em um bloco por bimestre. */
export function porBimestre(linhas: LinhaDeNota[]) {
  const blocos = new Map<string, { titulo: string; notas: LinhaDeNota[] }>();
  for (const linha of linhas) {
    const chave = `${linha.ano}-${linha.bimestre}`;
    const bloco = blocos.get(chave) ?? { titulo: `${linha.bimestre}º bimestre de ${linha.ano}`, notas: [] };
    bloco.notas.push(linha);
    blocos.set(chave, bloco);
  }
  return [...blocos.values()];
}

/** O que a família lê sobre a autorização de saída de um acampamento. */
export function rotuloDaSaida(situacao: string | null) {
  if (situacao === "autorizada") return "Saída autorizada";
  if (situacao === "recusada") return "Saída não autorizada";
  if (situacao === "revogada") return "Autorização de saída revogada";
  return "Falta a autorização de saída";
}

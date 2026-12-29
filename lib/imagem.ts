/**
 * Situação da autorização de uso de imagem. Só `autorizada` permite
 * fotografar; todo o resto, inclusive não ter registro, é não.
 */
export const SITUACOES_DE_IMAGEM = {
  sem_registro: { rotulo: "Sem registro", tom: "neutral" },
  enviada: { rotulo: "Enviada aos pais", tom: "warning" },
  autorizada: { rotulo: "Autorizado", tom: "positive" },
  recusada: { rotulo: "Não autorizado", tom: "negative" },
  revogada: { rotulo: "Revogado", tom: "negative" },
  vencida: { rotulo: "Vencido", tom: "warning" },
} as const;

export type SituacaoDeImagem = keyof typeof SITUACOES_DE_IMAGEM;

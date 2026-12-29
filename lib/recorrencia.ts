/**
 * Texto de um horário recorrente. Puro, fora do componente de formulário,
 * porque a tela de Estrutura renderiza isso no servidor.
 */
export const DIAS_DA_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];


type Horario = {
  frequencia: "semanal" | "mensal_dia_fixo" | "mensal_ordinal";
  dia_semana: number | null;
  dia_do_mes: number | null;
  semana_do_mes: number | null;
};

/** Rótulo curto e legível de um horário recorrente, qualquer que seja o padrão. */
export function rotuloDaRecorrencia(h: Horario) {
  if (h.frequencia === "mensal_dia_fixo" && h.dia_do_mes !== null) {
    return `Todo dia ${h.dia_do_mes} do mês`;
  }
  if (h.dia_semana === null) return "Recorrência";

  const dia = DIAS_DA_SEMANA[h.dia_semana].toLowerCase();
  // sábado e domingo são masculinos; os dias "-feira", femininos
  const masculino = h.dia_semana === 0 || h.dia_semana === 6;

  if (h.frequencia === "semanal") return `${masculino ? "Todo" : "Toda"} ${dia}`;
  if (h.frequencia === "mensal_ordinal" && h.semana_do_mes !== null) {
    const ultima = masculino ? "Último" : "Última";
    const ordinal = h.semana_do_mes === -1 ? ultima : `${h.semana_do_mes}${masculino ? "º" : "ª"}`;
    return `${ordinal} ${dia} do mês`;
  }
  return "Recorrência";
}

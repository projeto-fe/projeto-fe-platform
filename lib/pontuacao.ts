/**
 * Duas pessoas vendo a mesma briga lançam o mesmo ponto. Dentro desta janela,
 * criança + motivo repetidos viram um aviso, não um bloqueio: a criança pode
 * ter brigado duas vezes, e quem decide é quem está olhando.
 */
export const JANELA_DE_DUPLICIDADE_EM_MINUTOS = 10;

export type EventoRecente = {
  id: string;
  motivo_id: string | null;
  lancado_por: string;
  lancado_em: string;
  estorna_evento_id: string | null;
};

/**
 * O lançamento mais novo com o mesmo motivo que ainda vale. Recebe os eventos
 * de uma criança só, já recortados pela janela. Um estorno é sempre posterior
 * ao original, então os dois caem no mesmo recorte.
 */
export function acharDuplicado(eventos: EventoRecente[], motivoId: string): EventoRecente | null {
  const estornados = new Set(eventos.map((e) => e.estorna_evento_id).filter(Boolean));

  return (
    eventos
      .filter((e) => e.motivo_id === motivoId && !estornados.has(e.id))
      .sort((a, b) => Date.parse(b.lancado_em) - Date.parse(a.lancado_em))[0] ?? null
  );
}

export function haQuantoTempo(iso: string, agora = Date.now()): string {
  const minutos = Math.floor((agora - Date.parse(iso)) / 60_000);
  return minutos < 1 ? "agora mesmo" : `há ${minutos} min`;
}

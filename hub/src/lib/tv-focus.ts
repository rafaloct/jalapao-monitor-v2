/**
 * Partes puras do foco do telão (`?place=<id>`) — testáveis sem Next.
 * O hook que usa o roteador fica em components/tv/tv-focus.ts.
 */

/** Último atrativo focado — para devolver o foco de teclado ao voltar ao território. */
let lastFocusedPlaceId: string | null = null;

export function rememberFocusedPlace(id: string | null): void {
  if (id) lastFocusedPlaceId = id;
}

/** Lê e consome o último foco (só uma restauração por retorno). */
export function takeLastFocusedPlace(): string | null {
  const id = lastFocusedPlaceId;
  lastFocusedPlaceId = null;
  return id;
}

export function buildFocusQuery(current: URLSearchParams, id: string | null): string {
  const next = new URLSearchParams(current.toString());
  if (id) next.set('place', id);
  else next.delete('place');
  return next.toString();
}

/**
 * Converte o slug entregue pelo clique do mapa (`onMarkerClick`) no id do
 * atrativo que `?place=` espera. Sem correspondência → null (nada acontece).
 */
export function placeIdForSlug(
  markers: readonly { placeId: string; slug: string }[],
  slug: string,
): string | null {
  return markers.find((m) => m.slug === slug)?.placeId ?? null;
}

/** Tecla que ativa um alvo no telão (teclado, controle remoto). */
export function isActivationKey(key: string): boolean {
  return key === 'Enter' || key === ' ';
}

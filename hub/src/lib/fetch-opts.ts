/** Opção das buscas que alimentam telas públicas. */
export interface FetchOpts {
  /**
   * Servidor fora (rede, 5xx) sobe como erro em vez de virar lista vazia:
   * quem mostra a situação precisa distinguir "fora do ar" de "nada hoje".
   * Coleção ausente (404, servidor sem a migration) continua vazia.
   */
  strict?: boolean;
}

/** Relança a falha quando ela é indisponibilidade e a busca é estrita. */
export function rethrowIfUnavailable(err: unknown, opts: FetchOpts): void {
  if (!opts.strict) return;
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status !== 'number' || status === 0 || status >= 500) throw err;
}

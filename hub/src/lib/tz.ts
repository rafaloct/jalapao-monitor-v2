/**
 * Utilitários de timezone — Jalapão Monitor Hub
 *
 * POLÍTICA DE TIMEZONE
 * ────────────────────
 * • Armazenamento: todos os timestamps no PocketBase são UTC (sufixo Z).
 *   O PocketBase normaliza internamente para UTC independente do que for enviado.
 * • Exibição: toda hora/data exibida no Hub usa o fuso de Brasília (BRT = UTC-3,
 *   sem horário de verão — Brasil aboliu o DST em 2019).
 * • Filtros de API: os filtros usam UTC. "Hoje em BRT" começa às 03:00 UTC
 *   (meia-noite BRT). Isso é tratado em todayBRTRange().
 *
 * Justificativa: separar armazenamento universal de exibição local evita ambiguidade
 * em relatórios e permite que futuras integrações (outros fusos) não corrompam dados.
 */

export const TZ = 'America/Sao_Paulo';

/** Locale pt-BR com timezone de Brasília para todos os formatadores. */
const LOCALE = 'pt-BR';

/** Retorna a data atual em BRT como string YYYY-MM-DD (formato sv-SE = ISO date). */
export function todayBRT(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date());
}

/**
 * Retorna [início, fim] UTC para "hoje em BRT" como strings de filtro do PocketBase.
 * Ex: BRT 2026-03-20 → UTC "2026-03-20 03:00:00.000Z" até "2026-03-21 02:59:59.999Z"
 */
export function todayBRTRange(): [string, string] {
  const today = todayBRT(); // YYYY-MM-DD em BRT
  const tomorrow = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(
    new Date(Date.now() + 86400000),
  );
  return [`${today} 03:00:00.000Z`, `${tomorrow} 02:59:59.999Z`];
}

/**
 * Retorna [início, fim] UTC para uma data BRT específica (YYYY-MM-DD).
 */
export function dateBRTRange(dateBRT: string): [string, string] {
  const [y, m, d] = dateBRT.split('-').map(Number);
  // meia-noite BRT = 03:00 UTC do mesmo dia
  const start = new Date(Date.UTC(y, m - 1, d, 3, 0, 0, 0));
  const end   = new Date(Date.UTC(y, m - 1, d + 1, 2, 59, 59, 999));
  return [
    start.toISOString().replace('T', ' '),
    end.toISOString().replace('T', ' '),
  ];
}

/** [início, fim] UTC do dia 1º do mês até o fim do dia de `now`, em BRT. */
export function monthToDateBRTRange(now: Date = new Date()): [string, string] {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(now);
  return [dateBRTRange(`${today.slice(0, 7)}-01`)[0], dateBRTRange(today)[1]];
}

/** Extrai a hora local BRT (0-23) de um Date. */
export function hourBRT(d: Date): number {
  const s = new Intl.DateTimeFormat(LOCALE, {
    timeZone: TZ,
    hour: 'numeric',
    hour12: false,
  }).format(d);
  return Number(s);
}

/** Retorna os minutos desde meia-noite em BRT. */
export function minutesSinceMidnightBRT(d: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

/** Offset fixo de Brasília no formato ISO 8601 (sem horário de verão desde 2019). */
export const BRT_OFFSET = '-03:00';

/**
 * Hora local BRT "HH:MM" → hora ISO 8601 com offset ("08:00:00-03:00"),
 * para dados estruturados (schema.org `Time`). null quando a hora é inválida.
 */
export function isoTimeBRT(hhmm: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}:00${BRT_OFFSET}`;
}


/** Data BRT "YYYY-MM-DD" + hora "HH:MM" → instante (Date). */
export function hhmmToBRT(dateBRT: string, hhmm: string): Date {
  return new Date(`${dateBRT}T${hhmm}:00${BRT_OFFSET}`);
}

/** Extrai a data BRT como YYYY-MM-DD de um Date. */
export function dateBRTStr(d: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(d);
}

/** Formata hora em BRT: "07:30". */
export function fmtTimeBRT(d: Date | null | undefined): string {
  if (!d || isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(LOCALE, {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * O instante cai no dia de hoje em Brasília? A virada é à meia-noite BRT
 * (03:00 UTC), seja qual for o fuso do servidor ou do aparelho.
 */
export function isTodayBRT(d: Date, now: Date = new Date()): boolean {
  return dateBRTStr(d) === dateBRTStr(now);
}

/**
 * Selo de dado velho sem conexão (#268): "dados de 14:32 (sem conexão)".
 * A hora é a da última atualização que deu certo, em BRT — nunca a de agora,
 * para a cópia em cache não parecer medida ao vivo. null sem hora válida.
 */
export function offlineDataLabel(
  d: Date | string | null | undefined,
  template = 'dados de {time} (sem conexão)',
  /** Dia do dado já no idioma da página, para modelos com `{date}`. */
  day = '',
): string | null {
  if (!d) return null;
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return null;
  return template.replace('{date}', day).replace('{time}', fmtTimeBRT(date));
}

/** Formata data em BRT: "2026-03-20". */
export function fmtDateBRT(d: Date | null | undefined): string {
  if (!d || isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(d);
}

/** Label de dia da semana BRT: "Qui 20/03"; em outro idioma, "Thu, Mar 20". */
export function dayLabelBRT(d: Date, locale: string = LOCALE): string {
  if (locale !== LOCALE) {
    return d.toLocaleDateString(locale, { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
  }
  return d.toLocaleDateString(LOCALE, {
    timeZone: TZ,
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
}

/**
 * Retorna os últimos N dias em BRT como array [{ key: 'YYYY-MM-DD', label: 'Qui 20/03' }].
 * Índice 0 = mais antigo, último = hoje.
 */
export function lastNDaysBRT(n: number): { key: string; label: string }[] {
  const days: { key: string; label: string }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    days.push({ key: dateBRTStr(d), label: dayLabelBRT(d) });
  }
  return days;
}

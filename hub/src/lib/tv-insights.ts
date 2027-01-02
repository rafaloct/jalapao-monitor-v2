/**
 * Agregações das cenas do telão (pressão, números, origem, fluxo).
 *
 * Puro: recebe registros já carregados e devolve totais prontos para exibir.
 * Datas sempre em BRT (tz.ts). Origem só em totais, com limiar mínimo de
 * pessoas por linha (k-anonimato simples): o que fica abaixo vai para "Outras".
 */
import { dateBRTStr, hourBRT } from './tz';
import { isAttraction } from './territory-totals';

// ── Registros mínimos ─────────────────────────────────────────────────────────

export interface OriginShareRecord {
  kind: 'municipio' | 'uf' | 'pais' | 'nao_informado' | string;
  code: string;
  label: string;
  pax: number;
}

/** Uma chegada (grupo) com pax e, quando houver, a origem estruturada. */
export interface ArrivalRecord {
  placeId: string;
  pax: number;
  /** Data PocketBase (UTC) da chegada. */
  arrivalMs: number;
  origins?: OriginShareRecord[] | null;
}

// ── Origem ────────────────────────────────────────────────────────────────────

/** Código IBGE de UF (2 primeiros dígitos do município) → sigla. */
const UF_BY_IBGE: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL',
  '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR',
  '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF',
};

export const UF_NAMES: Record<string, string> = {
  RO: 'Rondônia', AC: 'Acre', AM: 'Amazonas', RR: 'Roraima', PA: 'Pará', AP: 'Amapá',
  TO: 'Tocantins', MA: 'Maranhão', PI: 'Piauí', CE: 'Ceará', RN: 'Rio Grande do Norte',
  PB: 'Paraíba', PE: 'Pernambuco', AL: 'Alagoas', SE: 'Sergipe', BA: 'Bahia',
  MG: 'Minas Gerais', ES: 'Espírito Santo', RJ: 'Rio de Janeiro', SP: 'São Paulo',
  PR: 'Paraná', SC: 'Santa Catarina', RS: 'Rio Grande do Sul', MS: 'Mato Grosso do Sul',
  MT: 'Mato Grosso', GO: 'Goiás', DF: 'Distrito Federal',
};

export interface RankItem {
  label: string;
  pax: number;
}

export interface OriginSummary {
  /** Pessoas com origem informada (municipio/uf/pais). */
  informed: number;
  /** Pessoas sem origem (campo vazio ou "não informado"). */
  notInformed: number;
  brasil: number;
  exterior: number;
  tocantins: number;
  cidades: RankItem[];
  ufs: RankItem[];
  paises: RankItem[];
}

/** Agrupa abaixo do limiar em "Outras" e ordena do maior para o menor. */
export function rankWithThreshold(map: Map<string, number>, minPax: number, top: number, othersLabel = 'Outras'): RankItem[] {
  const kept: RankItem[] = [];
  let others = 0;
  for (const [label, pax] of Array.from(map.entries())) {
    if (pax >= minPax) kept.push({ label, pax });
    else others += pax;
  }
  kept.sort((a, b) => b.pax - a.pax || a.label.localeCompare(b.label, 'pt-BR'));
  const shown = kept.slice(0, top);
  others += kept.slice(top).reduce((s, r) => s + r.pax, 0);
  if (others > 0) shown.push({ label: othersLabel, pax: others });
  return shown;
}

export function summarizeOrigins(
  arrivals: readonly ArrivalRecord[],
  opts: {
    minPax?: number;
    top?: number;
    others?: { cities: string; states: string; countries: string };
    /** Nome do país no idioma da tela, pelo código ISO; padrão = rótulo gravado. */
    countryName?: (code: string, label: string) => string;
  } = {},
): OriginSummary {
  const minPax = opts.minPax ?? 5;
  const top = opts.top ?? 8;
  const cidades = new Map<string, number>();
  const ufs = new Map<string, number>();
  const paises = new Map<string, number>();
  let informed = 0;
  let notInformed = 0;
  let brasil = 0;
  let exterior = 0;
  let tocantins = 0;
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  for (const a of arrivals) {
    const shares = (a.origins ?? []).filter((s) => s && s.pax > 0);
    const covered = shares.reduce((s, x) => s + x.pax, 0);
    // Pax do grupo sem fatia de origem conta como não informado.
    notInformed += Math.max(0, a.pax - covered);
    for (const s of shares) {
      if (s.kind === 'municipio') {
        const uf = UF_BY_IBGE[String(s.code).slice(0, 2)];
        informed += s.pax;
        brasil += s.pax;
        add(cidades, s.label, s.pax);
        if (uf) add(ufs, uf, s.pax);
        if (uf === 'TO') tocantins += s.pax;
      } else if (s.kind === 'uf') {
        informed += s.pax;
        brasil += s.pax;
        add(ufs, s.code, s.pax);
        if (s.code === 'TO') tocantins += s.pax;
      } else if (s.kind === 'pais') {
        informed += s.pax;
        if (s.code === 'BR') {
          brasil += s.pax;
        } else {
          exterior += s.pax;
          add(paises, opts.countryName?.(s.code, s.label) ?? s.label, s.pax);
        }
      } else {
        notInformed += s.pax;
      }
    }
  }
  const ufLabeled = new Map<string, number>();
  for (const [sigla, pax] of Array.from(ufs.entries())) ufLabeled.set(UF_NAMES[sigla] ?? sigla, pax);
  return {
    informed,
    notInformed,
    brasil,
    exterior,
    tocantins,
    cidades: rankWithThreshold(cidades, minPax, top, opts.others?.cities ?? 'Outras cidades'),
    ufs: rankWithThreshold(ufLabeled, minPax, top, opts.others?.states ?? 'Outros estados'),
    paises: rankWithThreshold(paises, minPax, top, opts.others?.countries ?? 'Outros países'),
  };
}

// ── Fluxo por hora ────────────────────────────────────────────────────────────

export interface HourlyCompare {
  /** Pax por hora BRT (0–23) hoje, ontem e mesmo dia da semana passada. */
  today: number[];
  yesterday: number[];
  lastWeek: number[];
  todayTotal: number;
  yesterdayTotal: number;
  lastWeekTotal: number;
  /** Hora de pico de hoje (null se ninguém chegou). */
  peakHour: number | null;
}

export function hourlyCompare(arrivals: readonly ArrivalRecord[], nowMs: number): HourlyCompare {
  const day = (ms: number) => dateBRTStr(new Date(ms));
  const keyToday = day(nowMs);
  const keyYesterday = day(nowMs - 86_400_000);
  const keyLastWeek = day(nowMs - 7 * 86_400_000);
  const today = new Array<number>(24).fill(0);
  const yesterday = new Array<number>(24).fill(0);
  const lastWeek = new Array<number>(24).fill(0);
  for (const a of arrivals) {
    const k = day(a.arrivalMs);
    const target = k === keyToday ? today : k === keyYesterday ? yesterday : k === keyLastWeek ? lastWeek : null;
    if (target) target[hourBRT(new Date(a.arrivalMs))] += a.pax;
  }
  const sum = (v: number[]) => v.reduce((s, x) => s + x, 0);
  const todayTotal = sum(today);
  let peakHour: number | null = null;
  if (todayTotal > 0) {
    peakHour = today.reduce((best, v, h) => (v > today[best] ? h : best), 0);
  }
  return {
    today,
    yesterday,
    lastWeek,
    todayTotal,
    yesterdayTotal: sum(yesterday),
    lastWeekTotal: sum(lastWeek),
    peakHour,
  };
}

// ── Pressão e capacidade ──────────────────────────────────────────────────────

export interface PressurePlace {
  id: string;
  name: string;
  type: string;
  capacity_total: number;
  todayPax: number;
  /** `null` sem capacidade cadastrada. */
  dailyTurnover: number | null;
  dailyQuotaRatio: number | null;
  capacityDaily: number | null;
  avgDurationMinutes: number | null;
  /** Permanências medidas por trás da média (peso); ausente = 1. */
  avgDurationSamples?: number;
  currentOccupancy: number;
  /** `false` = sem registro recente ou fechado: capacidade vazia não é vaga. */
  measured?: boolean;
}

export interface PressureSummary {
  /** Mais pressionados (maior giro diário), só quem recebeu gente hoje. */
  pressed: (PressurePlace & { dailyTurnover: number })[];
  /** Com folga: menor ocupação MEDIDA agora, para onde redistribuir o fluxo. */
  relaxed: PressurePlace[];
  /** Locais com cota diária normativa e quanto dela já foi usada. */
  quotas: PressurePlace[];
  /** Permanência média nos ATRATIVOS, ponderada pelo nº de permanências
   * medidas de cada um (minutos). Pousada/restaurante ficam fora: horas de
   * hospedagem/refeição não se somam a minutos na água. */
  avgStayMin: number | null;
  totalToday: number;
}

export function summarizePressure(places: readonly PressurePlace[], top = 6): PressureSummary {
  const withCap = places.filter((p) => p.capacity_total > 0);
  const pressed = withCap
    .filter((p): p is PressurePlace & { dailyTurnover: number } => p.todayPax > 0 && p.dailyTurnover !== null)
    .sort((a, b) => b.dailyTurnover - a.dailyTurnover || b.todayPax - a.todayPax)
    .slice(0, top);
  const pressedIds = new Set(pressed.map((p) => p.id));
  const relaxed = withCap
    .filter((p) => !pressedIds.has(p.id) && p.measured !== false)
    .sort(
      (a, b) =>
        a.currentOccupancy / a.capacity_total - b.currentOccupancy / b.capacity_total ||
        b.capacity_total - a.capacity_total ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
    .slice(0, top);
  const quotas = places
    .filter((p) => p.capacityDaily != null && p.capacityDaily > 0)
    .sort((a, b) => (b.dailyQuotaRatio ?? 0) - (a.dailyQuotaRatio ?? 0))
    .slice(0, top);
  const stays = places.filter(
    (p) => isAttraction(p.type) && p.avgDurationMinutes != null && p.avgDurationMinutes > 0,
  );
  const weight = (p: PressurePlace) => Math.max(1, p.avgDurationSamples ?? 1);
  const totalWeight = stays.reduce((s, p) => s + weight(p), 0);
  const avgStayMin = totalWeight
    ? Math.round(stays.reduce((s, p) => s + (p.avgDurationMinutes ?? 0) * weight(p), 0) / totalWeight)
    : null;
  return {
    pressed,
    relaxed,
    quotas,
    avgStayMin,
    totalToday: places.reduce((s, p) => s + p.todayPax, 0),
  };
}

// ── Números por grupo ─────────────────────────────────────────────────────────

export interface GroupTotal {
  key: string;
  now: number;
  today: number;
  places: number;
}

/** Pessoas agora e hoje por chave (tipo de local ou município), maior primeiro. */
export function totalsBy<T>(
  items: readonly T[],
  keyOf: (it: T) => string,
  nowOf: (it: T) => number,
  todayOf: (it: T) => number,
): GroupTotal[] {
  const m = new Map<string, GroupTotal>();
  for (const it of items) {
    const k = keyOf(it);
    const g = m.get(k) ?? { key: k, now: 0, today: 0, places: 0 };
    g.now += nowOf(it);
    g.today += todayOf(it);
    g.places += 1;
    m.set(k, g);
  }
  return Array.from(m.values()).sort((a, b) => b.today - a.today || b.now - a.now || b.places - a.places);
}

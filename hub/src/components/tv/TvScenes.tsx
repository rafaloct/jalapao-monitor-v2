'use client';

/**
 * Cenas do telão que alternam com o quadro de atrativos:
 * pressão e capacidade, território em números, origem dos visitantes e
 * fluxo do dia. Todas recebem o recorte já filtrado (tipo, município,
 * situação) — uma TV em São Félix mostra só São Félix.
 */

import { useMemo, type ReactNode } from 'react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { ATRATIVOS_I18N, atrativosLocale, interpolate, type AtrativosLang } from '@/lib/atrativos-i18n';
import { TV_I18N } from '@/lib/tv-i18n';
import type { PlaceType } from '@/lib/types';
import type { TvPlaceSummary } from '@/lib/tv-metrics';
import {
  hourlyCompare,
  summarizeOrigins,
  summarizePressure,
  totalsBy,
  type ArrivalRecord,
  type RankItem,
} from '@/lib/tv-insights';
import { placeRegion, regionShortLabel } from '@/lib/tv-filters';
import { hourBRT } from '@/lib/tz';
import { FlapDigits } from './TvFlap';

const DAY_MS = 86_400_000;

function fmtX(v: number, lang: AtrativosLang): string {
  const n = new Intl.NumberFormat(atrativosLocale(lang), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${n.format(v)}×`;
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

/** Painel com título âmbar, no estilo do quadro. */
function Panel({ title, hint, children, className = '' }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-h-0 flex flex-col rounded-2xl ring-1 ring-[#24262B] bg-[#0D0E10] overflow-hidden ${className}`}>
      <header className="flex items-baseline justify-between gap-4 px-6 h-[54px] shrink-0 bg-[#16130A] border-b-2 border-[#FFC83D]/70">
        <h3 className="text-[17px] font-bold uppercase tracking-[0.2em] text-[#FFC83D] truncate">{title}</h3>
        {hint && <span className="text-[16px] text-[#8B8A86] truncate">{hint}</span>}
      </header>
      <div className="flex-1 min-h-0 p-6">{children}</div>
    </section>
  );
}

/** Estado vazio que explica, em vez de parecer quebrado. */
function Quiet({ title, text }: { title: string; text: string }) {
  return (
    <div className="h-full grid place-items-center text-center px-8">
      <div className="space-y-3 max-w-[640px]">
        <p className="text-[30px] font-bold text-[#ECEAE6]">{title}</p>
        <p className="text-[20px] leading-snug text-[#8B8A86]">{text}</p>
      </div>
    </div>
  );
}

function Bar({ value, max, tone = 'bg-[#FFC83D]' }: { value: number; max: number; tone?: string }) {
  const w = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <span className="block h-[14px] rounded-full bg-[#1E2024] overflow-hidden" aria-hidden="true">
      <span className={`block h-full rounded-full ${tone}`} style={{ width: `${value > 0 ? w : 0}%` }} />
    </span>
  );
}

function Big({ label, value, unit, tone }: { label: string; value: number; unit: string; tone?: string }) {
  return (
    <div className="space-y-2">
      <p className="text-[15px] font-bold uppercase tracking-[0.22em] text-[#8B8A86]">{label}</p>
      <div className="flex items-end gap-3">
        <FlapDigits key={value} value={value} minDigits={value >= 100 ? 3 : 2} size="lg" tone={tone} />
        <span className="pb-2 text-[22px] text-[#8B8A86]">{unit}</span>
      </div>
    </div>
  );
}

// ── 1. Pressão e capacidade ──────────────────────────────────────────────────

export function TvPressureScene({ rows }: { rows: TvPlaceSummary[] }) {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang].pressure;
  const s = useMemo(
    () =>
      summarizePressure(
        rows.map(({ place, situation }) => ({
          id: place.id,
          name: place.name,
          type: place.type,
          capacity_total: place.capacity_total,
          todayPax: place.todayPax,
          dailyTurnover: place.dailyTurnover,
          dailyQuotaRatio: place.dailyQuotaRatio,
          capacityDaily: place.capacityDaily,
          avgDurationMinutes: place.avgDurationMinutes,
          avgDurationSamples: place.avgDurationSamples,
          currentOccupancy: place.currentOccupancy,
          measured: situation.level !== 'sem_registro' && situation.level !== 'fechado',
        })),
      ),
    [rows],
  );
  const maxTurn = Math.max(1, ...s.pressed.map((p) => p.dailyTurnover));
  // Sem nenhuma medição não dá para dizer que está tudo cheio nem vazio.
  const anyMeasured = rows.some((r) => r.situation.level !== 'sem_registro' && r.situation.level !== 'fechado');
  return (
    <div className="h-full grid grid-cols-[1fr_1fr_420px] gap-6">
      <Panel title={t.pressedTitle} hint={t.pressedHint}>
        {s.pressed.length === 0 ? (
          <Quiet
            title={t.noneTitle}
            text={t.noneBody}
          />
        ) : (
          <ul className="space-y-5">
            {s.pressed.map((p) => (
              <li key={p.id} className="space-y-2">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[26px] font-bold text-[#F4F1EA] truncate">{p.name}</span>
                  <span
                    className={`shrink-0 text-[30px] font-extrabold tabular-nums ${
                      p.dailyTurnover >= 3 ? 'text-[#FF8A80]' : p.dailyTurnover >= 1.5 ? 'text-[#FFD66B]' : 'text-[#34D399]'
                    }`}
                  >
                    {fmtX(p.dailyTurnover, lang)}
                  </span>
                </div>
                <Bar
                  value={p.dailyTurnover}
                  max={maxTurn}
                  tone={p.dailyTurnover >= 3 ? 'bg-[#FF5A4E]' : p.dailyTurnover >= 1.5 ? 'bg-[#FFC83D]' : 'bg-[#34D399]'}
                />
                <p className="text-[17px] text-[#8B8A86] tabular-nums">
                  {interpolate(t.row, { count: p.todayPax, capacity: p.capacity_total })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={t.relaxedTitle} hint={t.relaxedHint}>
        {s.relaxed.length === 0 ? (
          <Quiet
            title={anyMeasured ? t.noRelaxedTitle : t.noDataTitle}
            text={anyMeasured ? t.noRelaxedBody : t.noDataBody}
          />
        ) : (
          <ul className="divide-y divide-[#1E2024]">
            {s.relaxed.map((p) => {
              const free = Math.max(0, p.capacity_total - p.currentOccupancy);
              return (
                <li key={p.id} className="flex items-center justify-between gap-4 py-3.5">
                  <span className="min-w-0">
                    <span className="block text-[24px] font-bold text-[#F4F1EA] truncate">{p.name}</span>
                    <span className="block text-[16px] text-[#8B8A86]">
                      {ATRATIVOS_I18N[lang].placeType[p.type as PlaceType].singular} ·{' '}
                      {regionShortLabel(placeRegion(p.id), TV_I18N[lang].otherRegions)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[28px] font-extrabold text-[#34D399] tabular-nums">{free}</span>
                    <span className="block text-[15px] text-[#8B8A86]">{t.freeSpots}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="min-h-0 flex flex-col gap-6">
        <Panel title={t.today} className="shrink-0">
          <div className="space-y-6">
            <Big label={t.visits} value={s.totalToday} unit={t.people} />
            <div className="space-y-1">
              <p className="text-[15px] font-bold uppercase tracking-[0.22em] text-[#8B8A86]">{t.avgStay}</p>
              <p className="text-[40px] font-extrabold text-[#F4F1EA] tabular-nums">
                {s.avgStayMin ? `${s.avgStayMin} min` : "—"}
              </p>
            </div>
          </div>
        </Panel>
        <Panel title={t.quotaTitle} className="flex-1">
          {s.quotas.length === 0 ? (
            <p className="text-[18px] leading-snug text-[#8B8A86]">
              {t.noQuota}
            </p>
          ) : (
            <ul className="space-y-4">
              {s.quotas.map((p) => (
                <li key={p.id} className="space-y-1.5">
                  <div className="flex justify-between gap-3 text-[19px]">
                    <span className="font-semibold text-[#ECEAE6] truncate">{p.name}</span>
                    <span className="tabular-nums text-[#BDBAB4]">{pct(p.dailyQuotaRatio ?? 0)}</span>
                  </div>
                  <Bar
                    value={Math.min(1, p.dailyQuotaRatio ?? 0)}
                    max={1}
                    tone={(p.dailyQuotaRatio ?? 0) >= 0.9 ? 'bg-[#FF5A4E]' : 'bg-[#FFC83D]'}
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ── 2. Território em números ─────────────────────────────────────────────────

function TotalsTable({ title, rows }: { title: string; rows: { label: string; now: number; today: number; places: number }[] }) {
  const t = TV_I18N[useAtrativosLang().lang].numbers;
  const max = Math.max(1, ...rows.map((r) => r.today));
  return (
    <Panel title={title} hint={t.hint}>
      <ul className="divide-y divide-[#1E2024]">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[minmax(0,1fr)_140px_120px] items-center gap-5 py-3.5">
            <div className="min-w-0 space-y-2">
              <p className="text-[25px] font-bold text-[#F4F1EA] truncate">
                {r.label} <span className="text-[17px] font-semibold text-[#8B8A86]">{interpolate(r.places === 1 ? t.placesOne : t.places, { count: r.places })}</span>
              </p>
              <Bar value={r.today} max={max} />
            </div>
            <div className="justify-self-end">
              <FlapDigits key={r.now} value={r.now} size="sm" tone={r.now > 0 ? 'text-[#34D399]' : undefined} />
            </div>
            <p className="text-right text-[30px] font-extrabold tabular-nums text-[#ECEAE6]">{r.today}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function TvNumbersScene({
  rows,
  townRows,
}: {
  rows: TvPlaceSummary[];
  /** Locais somados por município: os mesmos dos totais do rodapé. */
  townRows: TvPlaceSummary[];
}) {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang].numbers;
  const byType = useMemo(
    () =>
      totalsBy(rows, (r) => r.place.type, (r) => r.insidePax, (r) => r.place.todayPax)
        .map((g) => ({ ...g, label: ATRATIVOS_I18N[lang].placeType[g.key as PlaceType].plural }))
        .slice(0, 8),
    [rows, lang],
  );
  const byTown = useMemo(
    () =>
      totalsBy(townRows, (r) => placeRegion(r.place.id), (r) => r.insidePax, (r) => r.place.todayPax)
        .map((g) => ({ ...g, label: regionShortLabel(g.key, TV_I18N[lang].otherRegions) }))
        .slice(0, 8),
    [townRows, lang],
  );
  if (rows.length === 0) {
    return <Quiet title={t.noneTitle} text={t.noneBody} />;
  }
  return (
    <div className="h-full grid grid-cols-2 gap-6">
      <TotalsTable title={t.byType} rows={byType} />
      <TotalsTable title={t.byTown} rows={byTown} />
    </div>
  );
}

// ── 3. Origem dos visitantes ─────────────────────────────────────────────────

function Ranking({ title, items, extra }: { title: string; items: RankItem[]; extra?: Map<string, number> }) {
  const t = TV_I18N[useAtrativosLang().lang].origin;
  const max = Math.max(1, ...items.map((i) => i.pax));
  return (
    <Panel title={title} hint={extra ? t.hintMonthWeek : t.hintMonth}>
      {items.length === 0 ? (
        <p className="text-[19px] text-[#8B8A86]">{t.none}</p>
      ) : (
        <ol className="space-y-3.5">
          {items.map((it, i) => {
            const week = extra?.get(it.label);
            return (
              <li key={it.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[22px] font-bold text-[#F4F1EA] truncate">
                    <span className="mr-2 text-[#FFC83D] tabular-nums">{i + 1}</span>
                    {it.label}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <span className="text-[24px] font-extrabold text-[#ECEAE6]">{it.pax}</span>
                    {extra && (
                      <span className="ml-3 text-[17px] text-[#8B8A86]">{week == null ? '—' : week < 5 ? '<5' : week}</span>
                    )}
                  </span>
                </div>
                <Bar value={it.pax} max={max} />
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

export function TvOriginScene({ arrivals, nowMs }: { arrivals: ArrivalRecord[]; nowMs: number }) {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang].origin;
  const names = useMemo(() => {
    const regions = new Intl.DisplayNames([atrativosLocale(lang)], { type: 'region' });
    return {
      others: { cities: t.otherCities, states: t.otherStates, countries: t.otherCountries },
      // O rótulo gravado é em português; nos outros idiomas vale o código ISO.
      countryName: (code: string, label: string) =>
        lang !== 'pt' && /^[A-Z]{2}$/.test(code) ? regions.of(code) ?? label : label,
    };
  }, [lang, t]);
  const month = useMemo(() => summarizeOrigins(arrivals, { minPax: 5, top: 7, ...names }), [arrivals, names]);
  const week = useMemo(
    () => summarizeOrigins(arrivals.filter((a) => a.arrivalMs >= nowMs - 7 * DAY_MS), { minPax: 1, top: 999, ...names }),
    [arrivals, nowMs, names],
  );
  const weekCities = useMemo(() => new Map(week.cidades.map((c) => [c.label, c.pax])), [week]);
  const total = month.informed + month.notInformed;
  if (month.informed === 0) {
    return (
      <Quiet
        title={t.emptyTitle}
        text={t.emptyBody}
      />
    );
  }
  const brPct = month.informed ? month.brasil / month.informed : 0;
  return (
    <div className="h-full grid grid-cols-[440px_1fr_1fr] gap-6">
      <Panel title={t.whoTitle} hint={t.whoHint}>
        <div className="space-y-7">
          <Big label={t.withOrigin} value={month.informed} unit={interpolate(t.ofTotal, { total })} />
          <div className="space-y-3">
            <div className="flex h-[30px] rounded-lg overflow-hidden" aria-hidden="true">
              <span className="bg-[#34D399]" style={{ width: `${brPct * 100}%` }} />
              <span className="bg-[#38BDF8]" style={{ width: `${(1 - brPct) * 100}%` }} />
            </div>
            <div className="flex justify-between text-[21px] font-semibold">
              <span className="text-[#34D399]">{interpolate(t.brazil, { percent: pct(brPct) })}</span>
              <span className="text-[#38BDF8]">{interpolate(t.abroad, { percent: pct(1 - brPct) })}</span>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-[15px] font-bold uppercase tracking-[0.22em] text-[#8B8A86]">{t.fromTocantins}</p>
            <p className="text-[40px] font-extrabold text-[#F4F1EA] tabular-nums">
              {month.informed ? pct(month.tocantins / month.informed) : '—'}
            </p>
          </div>
          <p className="text-[16px] leading-snug text-[#8B8A86]">
            {t.note}
          </p>
        </div>
      </Panel>
      <Ranking title={t.cities} items={month.cidades} extra={weekCities} />
      <div className="min-h-0 grid grid-rows-2 gap-6">
        <Ranking title={t.states} items={month.ufs.slice(0, 5)} />
        <Ranking title={t.countries} items={month.paises.slice(0, 5)} />
      </div>
    </div>
  );
}

// ── 4. Fluxo do dia ──────────────────────────────────────────────────────────

const FIRST_HOUR = 5;
const LAST_HOUR = 21;

export function TvFlowScene({ arrivals, nowMs }: { arrivals: ArrivalRecord[]; nowMs: number }) {
  const t = TV_I18N[useAtrativosLang().lang].flow;
  const c = useMemo(() => hourlyCompare(arrivals, nowMs), [arrivals, nowMs]);
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  const max = Math.max(1, ...hours.map((h) => Math.max(c.today[h], c.yesterday[h], c.lastWeek[h])));
  const nowHour = hourBRT(new Date(nowMs));
  const ySoFar = c.yesterday.slice(0, nowHour + 1).reduce((s, v) => s + v, 0);
  const delta = c.todayTotal - ySoFar;
  return (
    <div className="h-full grid grid-cols-[1fr_400px] gap-6">
      <Panel title={t.title} hint={t.hint}>
        <div className="h-full flex flex-col">
          <div className="flex-1 min-h-0 flex items-end gap-[10px] pb-3">
            {hours.map((h) => (
              <div key={h} className="flex-1 h-full flex items-end justify-center gap-[3px]">
                <span
                  className="w-[30%] rounded-t-sm bg-[#3A3C42]"
                  style={{ height: `${(c.lastWeek[h] / max) * 100}%` }}
                  aria-hidden="true"
                />
                <span
                  className="w-[30%] rounded-t-sm bg-[#6E6C68]"
                  style={{ height: `${(c.yesterday[h] / max) * 100}%` }}
                  aria-hidden="true"
                />
                <span
                  className={`w-[40%] rounded-t-sm ${h === nowHour ? 'bg-[#FFD66B]' : 'bg-[#FFC83D]'}`}
                  style={{ height: `${(c.today[h] / max) * 100}%` }}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
          <div className="flex gap-[10px] border-t border-[#24262B] pt-2">
            {hours.map((h) => (
              <span
                key={h}
                className={`flex-1 text-center text-[17px] tabular-nums ${h === nowHour ? 'text-[#FFC83D] font-bold' : 'text-[#8B8A86]'}`}
              >
                {String(h).padStart(2, '0')}
              </span>
            ))}
          </div>
          <div className="flex gap-8 pt-4 text-[18px] text-[#BDBAB4]">
            <span className="inline-flex items-center gap-2"><span className="w-4 h-4 rounded-sm bg-[#FFC83D]" />{t.today}</span>
            <span className="inline-flex items-center gap-2"><span className="w-4 h-4 rounded-sm bg-[#6E6C68]" />{t.yesterday}</span>
            <span className="inline-flex items-center gap-2"><span className="w-4 h-4 rounded-sm bg-[#3A3C42]" />{t.lastWeek}</span>
          </div>
        </div>
      </Panel>
      <Panel title={t.summary}>
        {c.todayTotal === 0 && c.yesterdayTotal === 0 && c.lastWeekTotal === 0 ? (
          <Quiet title={t.emptyTitle} text={t.emptyBody} />
        ) : (
          <div className="space-y-7">
            <Big label={t.arrivalsToday} value={c.todayTotal} unit={t.people} tone="text-[#FFC83D]" />
            <div className="space-y-1">
              <p className="text-[15px] font-bold uppercase tracking-[0.22em] text-[#8B8A86]">{t.yesterdaySoFar}</p>
              <p className="text-[34px] font-extrabold text-[#ECEAE6] tabular-nums">
                {ySoFar}{' '}
                <span className={`text-[22px] ${delta > 0 ? 'text-[#FFD66B]' : delta < 0 ? 'text-[#34D399]' : 'text-[#8B8A86]'}`}>
                  {delta === 0 ? t.same : interpolate(t.delta, { delta: delta > 0 ? `+${delta}` : delta })}
                </span>
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-[15px] font-bold uppercase tracking-[0.22em] text-[#8B8A86]">{t.peak}</p>
              <p className="text-[34px] font-extrabold text-[#ECEAE6] tabular-nums">
                {c.peakHour != null ? `${String(c.peakHour).padStart(2, '0')}h` : '—'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-[15px] font-bold uppercase tracking-[0.22em] text-[#8B8A86]">{t.fullDay}</p>
              <p className="text-[22px] text-[#BDBAB4] tabular-nums">
                {interpolate(t.fullDayRow, { yesterday: c.yesterdayTotal, lastWeek: c.lastWeekTotal })}
              </p>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

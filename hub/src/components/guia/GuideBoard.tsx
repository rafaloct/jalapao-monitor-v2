'use client';

/**
 * Resumo e lista da visão do guia. Resumo, ordem, seção e números saem todos
 * da mesma situação ao vivo: antes só o selo se atualizava, e um atrativo
 * podia dizer "Lotado" e "Sem fila" ao mesmo tempo.
 */

import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, RefreshCw, WifiOff } from 'lucide-react';
import { GuideLink } from '@/components/guia/GuideLink';
import { GuideRoadKit } from '@/components/guia/GuideRoadKit';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { SituationBadge, UpdatedAt, dayIfNotToday, useLiveSituations } from '@/components/atrativos/LiveSituation';
import { interpolate } from '@/lib/atrativos-i18n';
import {
  groupByMunicipio,
  guideCardHref,
  guideOrder,
  guideSummary,
  isMeasured,
  withLiveSituations,
  type GuideCard,
} from '@/lib/portal';
import { matchesSearchQuery, type SituationLevel } from '@/lib/public-attractions';
import { SITE_I18N } from '@/lib/site-i18n';
import { fmtTimeBRT } from '@/lib/tz';

/** "1 pessoa", "2 pessoas": a lista é lida em voz alta por guias, sem "(s)". */
function plural(n: number, one: string, many: string): string {
  return interpolate(n === 1 ? one : many, { count: n });
}

function useGuideCards(cards: GuideCard[]): GuideCard[] {
  const live = useLiveSituations()?.situacoes;
  return useMemo(() => guideOrder(withLiveSituations(cards, live)), [cards, live]);
}

function useGuideText() {
  const { lang, t: a } = useAtrativosLang();
  return { a, t: SITE_I18N[lang].guide };
}

/**
 * Topo do resumo quando o dado não é de agora: diz isso antes de qualquer
 * número, com o dia e a hora em que ele chegou.
 */
function LastKnown({ updatedAt, failed }: { updatedAt: string; failed: boolean }) {
  const { lang } = useAtrativosLang();
  const t = SITE_I18N[lang].guide;
  const date = dayIfNotToday(updatedAt, lang);
  const time = fmtTimeBRT(new Date(updatedAt));
  const known = date ? interpolate(t.knownDate, { date, time }) : interpolate(t.knownToday, { time });
  return (
    <div role="status" className="mb-4 rounded-lg bg-jalapao-warnBg p-3 text-jalapao-warn">
      <p className="flex items-start gap-2 font-semibold">
        {failed && <WifiOff aria-hidden="true" size={20} className="mt-0.5 shrink-0" />}
        <span>{interpolate(failed ? t.offlineNow : t.checkingNow, { known })}</span>
      </p>
      {failed && <p className="mt-1 text-sm">{t.offlineNote}</p>}
    </div>
  );
}

export function GuideVerdict({ cards }: { cards: GuideCard[] }) {
  const { a, t } = useGuideText();
  const live = useLiveSituations();
  const ordered = useGuideCards(cards);
  const s = guideSummary(ordered);
  // "Fila em 2 atrativos" sem dizer quais obrigaria a rolar: os que pesam no roteiro vêm com nome.
  const pressing = ordered.filter((c) => c.situation.queueGroups > 0 || c.situation.level === 'lotado').slice(0, 3);
  const measured = s.total - s.unmeasured;
  const [busy, setBusy] = useState(false);
  const stale = live?.stale ?? false;

  const onRefresh = async () => {
    setBusy(true);
    await live?.refresh();
    setBusy(false);
  };

  const details = [
    s.queuePax > 0 ? plural(s.queuePax, t.waitingOne, t.waitingMany) : null,
    s.full > 0 ? plural(s.full, t.fullOne, t.fullMany) : null,
    measured > 0 ? interpolate(stale ? t.coverageStale : t.coverage, { measured, total: s.total }) : null,
  ].filter(Boolean);

  return (
    <section
      aria-label={stale ? t.lastKnownLabel : t.verdictLabel}
      className="rounded-2xl bg-jalapao-secondaryDeep p-5 text-white sm:p-6"
    >
      {live && stale && <LastKnown updatedAt={live.updatedAt} failed={live.failed} />}
      <p className="font-display text-2xl font-bold leading-tight sm:text-3xl">
        {measured === 0
          ? stale
            ? t.verdictNoneStale
            : t.verdictNone
          : s.withQueue === 0
            ? stale
              ? t.verdictClearStale
              : t.verdictClear
            : plural(s.withQueue, t.verdictQueueOne, t.verdictQueueMany)}
      </p>
      <p className="mt-2 text-base text-white/90">{measured === 0 ? t.verdictNoneBody : details.join(' · ')}</p>
      {pressing.length > 0 && (
        <ul className="mt-3">
          {pressing.map((c) => (
            <li key={c.id} className="border-t border-white/20">
              <GuideLink
                href={guideCardHref(c.id)}
                className="flex min-h-[44px] items-center justify-between gap-3 py-1 font-semibold underline-offset-4 hover:underline focus-visible:outline-white"
              >
                <span className="min-w-0">{c.title}</span>
                <span className="shrink-0 tabular-nums">
                  {c.situation.queueGroups > 0
                    ? plural(c.situation.queuePax, t.personOne, t.personMany)
                    : a.situation.lotado}
                </span>
              </GuideLink>
            </li>
          ))}
        </ul>
      )}
      <div className={`${pressing.length > 0 ? '' : 'mt-4 '}flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/20 pt-3`}>
        <div className="min-w-0 flex-1 basis-48">
          {!stale && <UpdatedAt onDark />}
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          aria-disabled={busy}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/60 px-4 text-sm font-semibold hover:bg-white/10 focus-visible:outline-white"
        >
          <RefreshCw aria-hidden="true" size={16} className={busy ? 'animate-spin' : ''} />
          {busy ? t.refreshing : t.refresh}
        </button>
      </div>
    </section>
  );
}

const BAR_CLASS: Partial<Record<SituationLevel, string>> = {
  livre: 'bg-jalapao-ok',
  movimentado: 'bg-jalapao-accent',
  lotado: 'bg-jalapao-danger',
};

function MeasuredRow({ card }: { card: GuideCard }) {
  const { a, t } = useGuideText();
  const s = card.situation;
  const water = card.type === 'fervedouro';
  const occupancy =
    s.limit !== null
      ? interpolate(water ? t.inWaterLimit : t.onSiteLimit, { count: s.occupancy, limit: s.limit })
      : interpolate(water ? t.inWater : t.onSite, { count: s.occupancy });
  return (
    <li>
      <GuideLink
        href={guideCardHref(card.id)}
        className="group flex items-center gap-2 p-4 hover:bg-jalapao-ground focus-visible:-outline-offset-2"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-3">
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold leading-snug group-hover:underline">{card.title}</span>
              <span className="block text-sm text-jalapao-textMuted">
                {a.placeType[card.type].singular}
                {card.municipio ? ` · ${card.municipio}` : ''}
              </span>
            </span>
            <span className="shrink-0">
              <SituationBadge id={card.id} fallback={s} />
            </span>
          </span>
          <span className="mt-2 block text-base font-semibold tabular-nums">
            {s.queueGroups > 0
              ? interpolate(t.queue, {
                  groups: plural(s.queueGroups, t.groupOne, t.groupMany),
                  people: plural(s.queuePax, t.personOne, t.personMany),
                })
              : t.noQueue}
          </span>
          {s.limit !== null && (
            <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-jalapao-border">
              <span
                className={`block h-full rounded-full ${BAR_CLASS[s.level] ?? 'bg-jalapao-textMuted'}`}
                style={{ width: `${Math.min(100, (s.occupancy / s.limit) * 100)}%` }}
              />
            </span>
          )}
          <span className="mt-1 block text-sm tabular-nums text-jalapao-textMuted">
            {[
              occupancy,
              s.dailyQuotaReached ? t.quotaReached : null,
              s.lastActivityAt ? interpolate(t.lastRecord, { time: fmtTimeBRT(new Date(s.lastActivityAt)) }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <ChevronRight aria-hidden="true" size={20} className="shrink-0 text-jalapao-textMuted" />
      </GuideLink>
    </li>
  );
}

/** Linha curta: o título da seção já diz "sem registro"; só o que difere aparece aqui. */
function UnmeasuredRow({ card }: { card: GuideCard }) {
  const { a, t } = useGuideText();
  const s = card.situation;
  return (
    <li className="border-b border-jalapao-border">
      <GuideLink
        href={guideCardHref(card.id)}
        className="group flex min-h-[56px] items-center gap-2 py-2 hover:bg-jalapao-surface"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug group-hover:underline">{card.title}</span>
          <span className="block text-sm tabular-nums text-jalapao-textMuted">
            {a.placeType[card.type].singular}
            {s.lastActivityAt
              ? ` · ${interpolate(t.lastRecord, { time: fmtTimeBRT(new Date(s.lastActivityAt)) })}`
              : ''}
          </span>
        </span>
        {s.level === 'fechado' && <SituationBadge id={card.id} fallback={s} />}
        <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-jalapao-textMuted" />
      </GuideLink>
    </li>
  );
}

const FIELD =
  'min-h-[44px] w-full rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-3 text-base text-jalapao-text placeholder:text-jalapao-textMuted';

export function GuideList({ cards }: { cards: GuideCard[] }) {
  const { a, t } = useGuideText();
  const [municipio, setMunicipio] = useState('');
  const [query, setQuery] = useState('');
  const all = useGuideCards(cards);
  const stale = useLiveSituations()?.stale ?? false;

  const municipios = useMemo(
    () => groupByMunicipio(cards).flatMap((g) => (g.municipio ? [{ name: g.municipio, count: g.cards.length }] : [])),
    [cards],
  );

  // O filtro mora na URL: voltar da ficha de um atrativo devolve a mesma lista.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('municipio') ?? '';
    if (municipios.some((x) => x.name === m)) setMunicipio(m);
    setQuery(params.get('q') ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na abertura da página
  }, []);

  const apply = (nextMunicipio: string, nextQuery: string) => {
    setMunicipio(nextMunicipio);
    setQuery(nextQuery);
    const params = new URLSearchParams();
    if (nextMunicipio) params.set('municipio', nextMunicipio);
    if (nextQuery.trim()) params.set('q', nextQuery.trim());
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `/guia?${qs}` : '/guia');
  };

  const shown = all.filter(
    (c) =>
      (!municipio || c.municipio === municipio) &&
      matchesSearchQuery(`${c.title} ${c.name} ${c.municipio ?? ''}`, query),
  );
  const measured = shown.filter(isMeasured);
  const unmeasured = shown.filter((c) => !isMeasured(c));
  const filtering = Boolean(municipio || query.trim());

  return (
    <section id="atrativos" aria-labelledby="atrativos-titulo" tabIndex={-1} className="scroll-mt-4 focus:outline-none">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="atrativos-titulo" className="font-display text-2xl font-bold">
          {t.listTitle}
        </h2>
        <p role="status" className="text-sm text-jalapao-textMuted">
          {shown.length === 1 ? a.index.oneAttraction : interpolate(a.index.manyAttractions, { count: shown.length })}
        </p>
      </div>

      <GuideRoadKit ids={cards.map((c) => c.id)} />

      <div role="search" className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="guia-busca" className="mb-1 block text-sm font-medium">
            {a.index.searchLabel}
          </label>
          <input
            id="guia-busca"
            type="search"
            value={query}
            onChange={(e) => apply(municipio, e.target.value)}
            placeholder={a.index.searchPlaceholder}
            autoComplete="off"
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="guia-municipio" className="mb-1 block text-sm font-medium">
            {a.index.municipio}
          </label>
          <select id="guia-municipio" value={municipio} onChange={(e) => apply(e.target.value, query)} className={FIELD}>
            <option value="">{a.index.allMunicipios}</option>
            {municipios.map((m) => (
              <option key={m.name} value={m.name}>
                {`${m.name} (${m.count})`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtering && (
        <div className="mt-3">
          {shown.length === 0 && <p className="mb-3 text-base">{a.index.noResults}</p>}
          <button type="button" onClick={() => apply('', '')} className="btn-secondary">
            {a.index.clearFilters}
          </button>
        </div>
      )}

      {measured.length > 0 && (
        <section aria-labelledby="com-registro" className="mt-6">
          <h3 id="com-registro" className="font-display text-xl font-bold">
            {stale ? t.measuredTitleStale : t.measuredTitle}
          </h3>
          <p className="text-sm text-jalapao-textMuted">{t.measuredOrder}</p>
          <ul className="panel mt-3 divide-y divide-jalapao-border overflow-hidden">
            {measured.map((c) => (
              <MeasuredRow key={c.id} card={c} />
            ))}
          </ul>
        </section>
      )}

      {unmeasured.length > 0 && (
        <section aria-labelledby="sem-registro" className="mt-8">
          <h3 id="sem-registro" className="font-display text-xl font-bold">
            {stale ? t.unmeasuredTitleStale : t.unmeasuredTitle}
          </h3>
          <p className="max-w-2xl text-sm text-jalapao-textMuted">{t.unmeasuredNote}</p>
          {groupByMunicipio(unmeasured).map((g) => (
            <div key={g.municipio ?? ''} className="mt-5">
              <h4 className="border-b-2 border-jalapao-borderStrong pb-1 text-sm font-semibold text-jalapao-primaryDeep">
                {`${g.municipio ?? t.noMunicipio} (${g.cards.length})`}
              </h4>
              <ul className="sm:grid sm:grid-cols-2 sm:gap-x-6">
                {g.cards.map((c) => (
                  <UnmeasuredRow key={c.id} card={c} />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </section>
  );
}

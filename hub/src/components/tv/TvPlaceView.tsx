'use client';

/* eslint-disable @next/next/no-img-element -- foto pública do PocketBase; sem next/image no kiosk */
/**
 * Telão no atrativo (`/tv?place=<id>`).
 *
 * TV 16:9, tela inteira, sem rolagem. Esquerda: foto do lugar com nome e o
 * status em letras grandes (o que o turista precisa saber de longe). Direita:
 * números, fila e grupos dentro (só códigos anônimos — LGPD), fluxo do dia e
 * atrativos vizinhos.
 */

import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { Rich } from '@/components/Rich';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import { ATRATIVOS_I18N, atrativosUnitLabel, interpolate } from '@/lib/atrativos-i18n';
import { localizeOffer } from '@/lib/offer-i18n';
import { TV_I18N, directiveText, type TvDictionary } from '@/lib/tv-i18n';
import type { HourlyFlowPoint } from '@/lib/places-service';
import {
  resolveTvFocusHero,
  type TvFocusHeroTone,
  type TvGroupSnapshot,
  type TvPlaceSummary,
} from '@/lib/tv-metrics';
import type { NearbyPlaceView } from '@/lib/nearby-places';
import type { MapMarkerProjection } from '@/lib/map-projection';
import { placePhotoCredit, placePhotoUrl, placeSubtitle } from '@/lib/place-media';
import { TvPlaceGlyph } from './TvPlaceGlyph';
import { LEVEL_TONE } from './TvTerritoryView';
import type { PublicDailyOffer } from '@/lib/daily-offers';
import { fmtTimeBRT } from '@/lib/tz';

interface TvPlaceViewProps {
  summary: TvPlaceSummary;
  hourlyFlow: HourlyFlowPoint[];
  nearby?: NearbyPlaceView[];
  /** Mantidos na assinatura (o mapa do corredor saiu do telão por espaço). */
  mapMarkers?: MapMarkerProjection[];
  anchorSlug?: string;
  anchorClusterId?: string;
  offers?: PublicDailyOffer[];
}

const HERO_STATUS: Record<TvFocusHeroTone, string> = {
  ok: 'bg-[#4ADE80] text-[#062012]',
  warn: 'bg-[#F7C948] text-[#231802]',
  critical: 'bg-[#F87171] text-[#2A0707]',
  neutral: 'bg-[#2C2E33] text-[#F4F1EA] ring-1 ring-[#4B4E57]',
};

const GROUP_TIME: Record<TvGroupSnapshot['tone'], string> = {
  ok: 'text-[#7DD3FC]',
  warn: 'text-[#FDE68A]',
  critical: 'text-[#FECACA]',
};

function GroupList({
  title,
  groups,
  empty,
  caption,
  accent,
  t,
}: {
  title: string;
  groups: TvGroupSnapshot[];
  empty: string;
  caption: string;
  accent: string;
  t: TvDictionary['place'];
}) {
  const shown = groups.slice(0, 5);
  const rest = groups.length - shown.length;
  return (
    <div className="min-h-0 rounded-3xl bg-[#0D0E10] ring-1 ring-[#24262B] flex flex-col overflow-hidden">
      <h3 className={`px-6 pt-5 pb-3 border-b border-[#24262B] font-display text-2xl font-bold ${accent}`}>
        {title}
      </h3>
      {shown.length === 0 ? (
        <p className="m-auto px-6 text-xl text-[#8B8A86] text-center">{empty}</p>
      ) : (
        <ul className="flex-1 min-h-0 divide-y divide-[#24262B]">
          {shown.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-4 px-6 py-3 tabular-nums">
              <div className="min-w-0">
                <p className="font-display text-[1.75rem] leading-tight font-bold text-[#F4F1EA]">{g.code}</p>
                <p className="text-lg text-[#8B8A86]">
                  {g.pax} {g.pax === 1 ? t.person : t.people}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className={`font-display text-[1.75rem] leading-tight font-bold ${GROUP_TIME[g.tone]}`}>
                  {g.minutes} min
                </p>
                <p className="text-lg text-[#8B8A86]">{caption}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rest > 0 && (
        <p className="px-6 py-2 text-lg text-[#8B8A86] border-t border-[#24262B]">
          {interpolate(rest === 1 ? t.moreOne : t.moreMany, { count: rest })}
        </p>
      )}
    </div>
  );
}

export function TvPlaceView({
  summary,
  hourlyFlow,
  nearby = [],
  offers = [],
}: TvPlaceViewProps) {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang].place;
  const status = ATRATIVOS_I18N[lang].situation;
  const {
    place,
    directive,
    insidePax,
    queuePax,
    queueGroupsCount,
    maxQueueWaitMin,
    nextCycleCue,
    queueGroups,
    insideGroups,
    alerts,
    situation,
  } = summary;

  const unit = atrativosUnitLabel(ATRATIVOS_I18N[lang], PLACE_TYPE_CONFIG[place.type].unit);
  const typeName = ATRATIVOS_I18N[lang].placeType[place.type].singular;
  const isFervedouro = place.type === 'fervedouro';
  const tone = LEVEL_TONE[place.capacityLevel];
  const occPct = place.occupancyRatio === null ? null : Math.min(100, Math.round(place.occupancyRatio * 100));
  const free = Math.max(0, place.capacity_total - insidePax);
  const photo = placePhotoUrl(place);
  const credit = placePhotoCredit(place.id);
  const subtitle = placeSubtitle(place.id, lang);
  const alert = alerts.find((a) => a.severity === 'critical') ?? alerts.find((a) => a.severity === 'warn');
  const maxHourly = Math.max(1, ...hourlyFlow.map((h) => h.pax));
  const offer = offers.find((item) => item.place.placeId === place.id);
  const offerText = offer ? localizeOffer(offer, lang) : null;
  const hero = resolveTvFocusHero(situation, directiveText(directive, lang), lang);

  return (
    <main id="conteudo-tv" className="flex-1 min-h-0 grid grid-cols-12 gap-6 px-8 pb-8 pt-6">
      {/* Foto + identidade + status */}
      <section
        aria-labelledby="titulo-tv-atrativo"
        className="col-span-5 min-h-0 relative rounded-3xl overflow-hidden ring-1 ring-[#24262B] bg-[#0D0E10]"
      >
        {photo ? (
          <img src={photo} alt="" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#2A2410,transparent_70%)]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090A] via-[#08090A]/70 to-transparent" />
        <div className="relative h-full flex flex-col justify-end gap-5 p-8 pb-28">
          <div className="flex items-center gap-4">
            <TvPlaceGlyph place={place} size="lg" />
            <p className="text-2xl font-semibold uppercase tracking-[0.12em] text-[#FFC83D]">
              {typeName}
            </p>
          </div>
          <div>
            <h1
              id="titulo-tv-atrativo"
              className="font-display text-[4rem] leading-[1.02] font-bold tracking-tight text-white [text-wrap:balance]"
            >
              {place.name}
            </h1>
            {subtitle && <p className="mt-3 text-2xl text-[#D6D3CE] [text-wrap:balance]">{subtitle}</p>}
          </div>
          <div className="space-y-3">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#D6D3CE]">
              {t.publicStatus}
            </p>
            <span
              className={`inline-block rounded-2xl px-6 py-3 font-display text-[2.25rem] leading-none font-bold uppercase tracking-wide ${HERO_STATUS[hero.tone]}`}
            >
              {hero.badge}
            </span>
            <p className="text-2xl font-medium text-white [text-wrap:balance]">{hero.headline}</p>
            {hero.directiveLabel && (
              <p className="text-xl text-[#D6D3CE] [&_strong]:font-semibold [&_strong]:text-white">
                <Rich text={t.directive} values={{ label: hero.directiveLabel }} />
              </p>
            )}
          </div>
          {photo && credit && (
            <p className="absolute top-4 right-5 rounded-md bg-black/60 px-2.5 py-1 text-sm text-white/90">{interpolate(t.photo, { credit })}</p>
          )}
        </div>
      </section>

      {/* Números e grupos */}
      <section aria-label={t.statusNow} className="col-span-7 min-h-0 flex flex-col gap-5">
        {offer && offerText && (
          <div className="flex items-center justify-between gap-5 rounded-2xl bg-[#33270A] px-6 py-4 ring-1 ring-[#F7C948]/50">
            <div className="min-w-0">
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#F7C948]">
                {t.todayInJalapao}
              </p>
              <p className="truncate text-2xl font-bold text-[#FFF8DA]">
                <span lang={offerText.lang.title}>{offerText.title}</span>
                {offerText.price && <span lang={offerText.lang.price}> · {offerText.price}</span>}
              </p>
            </div>
            <p className="shrink-0 text-xl font-semibold text-[#FDE68A]">
              {interpolate(t.until, { time: fmtTimeBRT(new Date(offer.validTo)) })}
            </p>
          </div>
        )}
        {alert && (
          <div
            role="status"
            className={`flex items-center gap-4 rounded-2xl px-6 py-4 ring-1 ${
              alert.severity === 'critical'
                ? 'bg-[#3A1212] ring-[#F87171]/60 text-[#FECACA]'
                : 'bg-[#33270A] ring-[#F7C948]/50 text-[#FDE68A]'
            }`}
          >
            {alert.severity === 'critical' ? (
              <ShieldAlert className="w-8 h-8 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-8 h-8 shrink-0" aria-hidden="true" />
            )}
            <p className="text-2xl font-bold truncate">{alert.title}</p>
            <p className="text-xl text-[#F4F1EA]/85 truncate">{alert.detail}</p>
          </div>
        )}

        <div className="grid grid-cols-3 gap-4 tabular-nums">
          <div className="rounded-3xl bg-[#0D0E10] ring-1 ring-[#24262B] px-6 py-5">
            <p className="text-base font-semibold uppercase tracking-[0.14em] text-[#8B8A86]">
              {isFervedouro ? t.inWater : t.inside}
            </p>
            <p className="mt-2 flex items-baseline gap-2">
              <span className={`font-display text-[4.75rem] leading-none font-bold ${tone.text}`}>
                {insidePax}
              </span>
              <span className="text-2xl text-[#BDBAB4]">/ {place.capacity_total}</span>
            </p>
            <div className="mt-3 h-3 rounded-full bg-[#1E2024] overflow-hidden" aria-hidden="true">
              {occPct !== null && (
                <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${occPct}%` }} />
              )}
            </div>
            <p className="mt-2 text-lg text-[#BDBAB4]">
              {place.capacity_total <= 0
                ? t.noCapacity
                : free > 0
                  ? interpolate(free === 1 ? t.freeOne : t.freeMany, { count: free })
                  : t.noneFree}
            </p>
          </div>

          <div className="rounded-3xl bg-[#0D0E10] ring-1 ring-[#24262B] px-6 py-5">
            <p className="text-base font-semibold uppercase tracking-[0.14em] text-[#8B8A86]">{t.queue}</p>
            <p className="mt-2 flex items-baseline gap-2">
              <span
                className={`font-display text-[4.75rem] leading-none font-bold ${
                  queuePax > 0 ? 'text-[#FDE68A]' : 'text-[#F4F1EA]'
                }`}
              >
                {queuePax}
              </span>
              <span className="text-2xl text-[#BDBAB4]">{queuePax === 1 ? t.person : t.people}</span>
            </p>
            <p className="mt-3 text-lg text-[#BDBAB4]">
              {queuePax > 0
                ? interpolate(queueGroupsCount === 1 ? t.queueOne : t.queueMany, {
                    count: queueGroupsCount,
                    minutes: maxQueueWaitMin,
                  })
                : t.noWait}
            </p>
            {isFervedouro && nextCycleCue && (
              <p className="text-lg text-[#7DD3FC] truncate">{nextCycleCue}</p>
            )}
          </div>

          <div className="rounded-3xl bg-[#0D0E10] ring-1 ring-[#24262B] px-6 py-5">
            <p className="text-base font-semibold uppercase tracking-[0.14em] text-[#8B8A86]">{t.today}</p>
            <p className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-[4.75rem] leading-none font-bold text-[#F4F1EA]">
                {place.todayPax}
              </span>
              <span className="text-2xl text-[#BDBAB4]">
                {place.capacityDaily ? `/ ${place.capacityDaily}` : unit}
              </span>
            </p>
            <p className="mt-3 text-lg text-[#BDBAB4]">
              {place.capacityDaily ? t.dailyLimit : t.sinceMidnight}
            </p>
          </div>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-2 gap-4">
          <GroupList
            t={t}
            title={t.nextTitle}
            groups={queueGroups}
            empty={t.nextEmpty}
            caption={t.waiting}
            accent="text-[#FDE68A]"
          />
          <GroupList
            t={t}
            title={isFervedouro ? t.waterTitle : t.insideTitle}
            groups={insideGroups}
            empty={isFervedouro ? t.poolFree : t.insideEmpty}
            caption={
              isFervedouro
                ? interpolate(summary.cycleFromFallback ? t.cycle : t.cycleToday, { minutes: summary.cycleMinutes })
                : t.onSite
            }
            accent="text-[#7DD3FC]"
          />
        </div>

        <div className="grid grid-cols-12 gap-4 h-44 shrink-0">
          <div className="col-span-7 rounded-3xl bg-[#0D0E10] ring-1 ring-[#24262B] px-6 py-4 flex flex-col">
            <p className="text-lg font-semibold text-[#BDBAB4]">{t.hourly}</p>
            <div
              className="flex-1 min-h-0 mt-2 grid items-end gap-1.5"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, hourlyFlow.length)}, minmax(0,1fr))` }}
              role="img"
              aria-label={interpolate(t.hourlyAt, { name: place.name })}
            >
              {hourlyFlow.map((h, i) => (
                <div key={h.hour} className="h-full flex flex-col justify-end items-center gap-1 min-w-0">
                  <div
                    className={`w-full rounded-t-md ${h.pax > 0 ? 'bg-[#FFC83D]' : 'bg-[#1E2024]'}`}
                    style={{ height: `${h.pax > 0 ? Math.max(10, (h.pax / maxHourly) * 100) : 4}%` }}
                  />
                  <span className="text-sm text-[#8B8A86] tabular-nums leading-none h-4">
                    {i % 2 === 0 ? h.hour.slice(0, 2) : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="col-span-5 rounded-3xl bg-[#0D0E10] ring-1 ring-[#24262B] px-6 py-4 overflow-hidden">
            <p className="text-lg font-semibold text-[#BDBAB4]">{t.nearby}</p>
            {nearby.length === 0 ? (
              <p className="mt-3 text-lg text-[#8B8A86]">{t.nearbyEmpty}</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {nearby.slice(0, 3).map((n) => (
                  <li key={n.placeId} className="flex items-baseline justify-between gap-3 text-lg">
                    <span className="font-semibold text-[#F4F1EA] truncate">{n.name}</span>
                    <span className="shrink-0 tabular-nums text-[#8B8A86]">
                      {status[n.situation]}
                      {n.roadReliable ? ` · ~${n.travelTimeMin} min` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

import { projectMapMarkers } from '@/lib/map-projection';
import type { RoadSurface } from '@/lib/types';
import { resolveCanonicalRoadSlug } from '@/lib/jalapao-roads';
import { RegiaoMapa } from '@/components/atrativos/RegiaoMapa';
import { GpsSheet } from '@/components/atrativos/GpsSheet';

import { cache, type CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRIOVIA } from '@/lib/triovia-palette';
import { AttractionMedia } from '@/components/atrativos/AttractionMedia';
import {
  LastActivityShort,
  LiveSituationProvider,
  OfflineDataSeal,
  SituationBadge,
  SituationPanel,
} from '@/components/atrativos/LiveSituation';
import { buildTouristAttractionJsonLd, serializeJsonLd } from '@/lib/attraction-seo';
import { resolveNearbyPlaces } from '@/lib/nearby-places';
import {
  HERO_PHOTO_THUMB,
  attractionTitle,
  buildSituationMap,
  findPublicAttraction,
  isPublicAttraction,
  mapLinkFor,
  municipioFor,
  operatingHoursLabel,
  pickAttractionVisual,
  responsibleVisitTips,
  visitWindowFor,
} from '@/lib/public-attractions';
import { localizeOffer } from '@/lib/offer-i18n';
import {
  localizedCopy,
  localizedDescription,
  localizedLicense,
  localizedMetaDescription,
} from '@/lib/place-content';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { placeSubtitle } from '@/lib/place-media';
import { KeepPageOffline } from '@/components/atrativos/AtrativosServiceWorker';
import { UntilTime } from '@/components/atrativos/NaHoraDoAparelho';
import { GuideLink } from '@/components/guia/GuideLink';
import { cameFromGuide, guideCardHref } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';
import { requestSiteUrl } from '@/lib/site-url';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import { fmtTimeBRT } from '@/lib/tz';
import { ATRATIVOS_I18N, OG_LOCALE, formatAtrativosKm, interpolate } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { RecentPhotos } from '@/components/atrativos/RecentPhotos';
import { publicContribSiteKey } from '@/lib/contrib/config';
import { listApproved } from '@/lib/contrib/store';
import { Suspense } from 'react';
import { ClimaDetalheAsync } from '@/components/atrativos/ClimaViajante';

export const dynamic = 'force-dynamic';

const TRIOVIA_VARS = {
  '--triovia-mineral': TRIOVIA.mineral,
  '--triovia-paper': TRIOVIA.paper,
  '--triovia-quartz': TRIOVIA.quartz,
} as CSSProperties;

/** Uma carga por requisição, compartilhada entre metadata e página. */
const loadSnapshot = cache(loadPublicAttractionsSnapshot);

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const lang = currentAtrativosLang();
  const t = ATRATIVOS_I18N[lang];
  const snap = await loadSnapshot();
  const place = findPublicAttraction(snap.places, params.id);
  // Local inexistente ou bloqueado pela governança: metadado neutro, sem nome.
  if (!place) return { title: t.meta.attractionNotFound, robots: { index: false } };

  const siteUrl = requestSiteUrl();
  const title = attractionTitle(place);
  const description = localizedMetaDescription(place, lang);
  const visual = pickAttractionVisual(place, HERO_PHOTO_THUMB);
  return {
    title,
    description,
    ...(siteUrl ? { alternates: { canonical: `${siteUrl}/atrativos/${encodeURIComponent(place.id)}` } } : {}),
    openGraph: {
      title: `${title} · Jalapão`,
      description,
      locale: OG_LOCALE[lang],
      type: 'article',
      ...(visual.kind === 'photo' ? { images: [{ url: visual.url, alt: interpolate(t.common.photoAlt, { title }) }] } : {}),
    },
    twitter: {
      card: visual.kind === 'photo' ? 'summary_large_image' : 'summary',
      title,
      description,
    },
  };
}

export default async function AtrativoPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const snap = await loadSnapshot();
  const place = findPublicAttraction(snap.places, params.id);
  if (!place) notFound();

  const lang = currentAtrativosLang();
  const t = ATRATIVOS_I18N[lang];
  const fromGuide = cameFromGuide(searchParams.de);
  // Contribuições públicas (CTB-1): fotos aprovadas + envio sem login.
  const contribSiteKey = publicContribSiteKey();
  const recentPhotos = await listApproved(place.id);
  const fmtKm = (km: number) => formatAtrativosKm(km, lang);
  const surfaceLabel: Record<RoadSurface, string> = {
    areia_4x4: t.detail.surfaceAreia,
    terra_batida: t.detail.surfaceTerra,
    asfalto_misto: t.detail.surfaceAsfalto,
  };

  const title = attractionTitle(place);
  const subtitle = placeSubtitle(place.id, lang);
  const municipio = municipioFor(place.id);
  const copy = localizedCopy(place.id, lang);
  const description = localizedDescription(place.id, lang);
  const visual = pickAttractionVisual(place, HERO_PHOTO_THUMB);
  const license = localizedLicense(place.id, lang);
  // Situação de todos os publicáveis: a da página + a de "Perto daqui" (mesma régua do índice).
  const situations = buildSituationMap(snap.places, snap.todayVisits, undefined, snap.todayReservations);
  const situation = situations[place.id];
  const window = visitWindowFor(place.name);
  const tips = responsibleVisitTips(place.type, lang);
  const map = mapLinkFor(place);
  const nearby = resolveNearbyPlaces(
    place,
    snap.places.filter(isPublicAttraction),
    { mode: 'discovery', now: snap.generatedAt, situations },
  )
    .filter((n) => situations[n.placeId])
    .slice(0, 6);
  const initial = Object.fromEntries(
    [place.id, ...nearby.map((n) => n.placeId)].map((id) => [id, situations[id]]),
  );
  // Mapa contextual: âncora + vizinhos listados (mesma situação da página).
  const anchorSlug = resolveCanonicalRoadSlug(place.name);
  const regionIds = new Set([place.id, ...nearby.map((n) => n.placeId)]);
  const regionMarkers = projectMapMarkers(
    snap.places.filter((p) => regionIds.has(p.id)),
    { now: snap.generatedAt, situations },
  );
  const unit = PLACE_TYPE_CONFIG[place.type]?.unit ?? 'pessoas';
  // Dados estruturados (schema.org TouristAttraction) — mesma foto do hero;
  // ícone/gradiente de fallback não viram `image`.
  const jsonLd = buildTouristAttractionJsonLd(place, { visual, siteUrl: requestSiteUrl(), lang });
  const hoursLabel = operatingHoursLabel(place.operating_hours, lang);
  const offers = snap.offers
    .filter((offer) => offer.place.placeId === place.id)
    .map((offer) => ({ offer, text: localizeOffer(offer, lang) }));

  return (
    <LiveSituationProvider
      initial={initial}
      initialUpdatedAt={snap.generatedAt.toISOString()}
    >
      {/* Ficha aberta pelo guia: fica disponível na estrada. */}
      {fromGuide && <KeepPageOffline path={guideCardHref(params.id)} />}
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
        />
      )}
      <article>
        {/* Hero */}
        <header className="relative isolate">
          <div className="relative h-[52vh] min-h-[280px] max-h-[560px] w-full overflow-hidden bg-jalapao-terra">
            <AttractionMedia
              visual={visual}
              type={place.type}
              alt={
                visual.kind === 'photo'
                  ? interpolate(t.common.photoAlt, { title })
                  : interpolate(t.common.typeAlt, { type: t.placeType[place.type].singular, title })
              }
              priority
            />
            <div
              aria-hidden="true"
              data-photo-text-overlay
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/85 to-black/60"
            />
            <div className="absolute inset-x-0 bottom-0">
              <div className="mx-auto max-w-4xl px-4 pb-6 sm:px-6 sm:pb-10">
                <p
                  data-photo-title-label
                  className="text-sm font-semibold uppercase tracking-wide text-white/90"
                >
                  {t.placeType[place.type].singular}
                  {municipio && ` · ${municipio}`}
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold leading-tight text-white drop-shadow sm:text-5xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-2 max-w-2xl text-base text-white/95 drop-shadow sm:text-lg">{subtitle}</p>
                )}
                {/* "Dá para ir agora?" responde na primeira tela, sem rolar a foto (W03). */}
                <a
                  href="#situacao"
                  className="mt-3 inline-flex min-h-[44px] flex-wrap items-center gap-2 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <SituationBadge id={place.id} fallback={situation} />
                  <LastActivityShort id={place.id} fallback={situation} />
                  {/* Dado de cache sem rede se denuncia já na primeira tela. */}
                  <OfflineDataSeal onDark />
                </a>
              </div>
            </div>
          </div>
          {visual.kind === 'photo' && visual.credit && (
            <p className="mx-auto max-w-4xl px-4 pt-2 text-right text-xs text-jalapao-textMuted sm:px-6">
              {interpolate(t.detail.photoCredit, { credit: visual.credit })}
              {license && ` · ${license}`}
            </p>
          )}
        </header>

        <div className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6">
          <nav aria-label={t.common.navigation}>
            <GuideLink
              href={fromGuide ? '/guia' : '/atrativos'}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg text-sm font-semibold text-jalapao-primaryDeep underline-offset-4 hover:underline"
            >
              <span aria-hidden="true">←</span>{' '}
              {fromGuide ? SITE_I18N[lang].guide.back : t.common.allAttractions}
            </GuideLink>
          </nav>

          {/* Texto convidativo (AIDA) */}
          <section aria-labelledby="sobre" className="space-y-4">
            <h2 id="sobre" className="font-display text-2xl font-bold text-jalapao-text sm:text-3xl">
              {copy?.chamada ?? t.detail.aboutFallback}
            </h2>
            {copy ? (
              <>
                <p className="text-lg leading-relaxed text-jalapao-text">{copy.proposta_valor}</p>
                {copy.experiencias.length > 0 && (
                  <ul className="grid gap-2 sm:grid-cols-3">
                    {copy.experiencias.map((e) => (
                      <li
                        key={e}
                        className="rounded-xl border border-jalapao-border bg-jalapao-surface p-4 text-base text-jalapao-text"
                      >
                        {e}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-base text-jalapao-textMuted">
                  <span className="font-semibold text-jalapao-text">{t.detail.forWho}</span>
                  {copy.para_quem}
                </p>
              </>
            ) : (
              description && <p className="text-lg leading-relaxed text-jalapao-text">{description}</p>
            )}
          </section>

          {/* Guia primeiro (#268): como visitar com responsabilidade e
              Planeje/Abrir no mapa acima da situação — o guia vale mesmo
              sem medição hoje; o número ao vivo vem depois. */}
          {/* Visita responsável */}
          <section aria-labelledby="responsavel" className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6">
            <h2 id="responsavel" className="font-display text-xl font-bold text-jalapao-text">
              {t.detail.responsibleTitle}
            </h2>
            <ul className="mt-3 space-y-2">
              {tips.map((tip) => (
                <li key={tip} className="flex gap-3 text-base text-jalapao-text">
                  <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-jalapao-primary" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Convite + mapa */}
          <section aria-labelledby="convite" className="rounded-2xl bg-jalapao-primaryDeep p-6 text-white sm:p-8">
            <h2 id="convite" className="font-display text-2xl font-bold">
              {t.detail.inviteTitle}
            </h2>
            {copy && <p className="mt-2 text-lg text-white/95">{copy.convite}</p>}
            <GpsSheet
              name={title}
              url={map.url}
              exact={map.exact}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-white px-5 py-2.5 font-semibold text-jalapao-primaryDeep hover:bg-jalapao-terraSoft"
            />
            {!map.exact && (
              <p className="mt-2 text-sm text-white/90">
                {t.detail.gpsUnexact}
              </p>
            )}
          </section>

          {/* Situação agora */}
          <div id="situacao" className="scroll-mt-4">
            <SituationPanel
              id={place.id}
              fallback={situation}
              unit={unit}
              isFervedouro={place.type === 'fervedouro'}
            />
          </div>

          <Suspense fallback={null}>
            <ClimaDetalheAsync municipio={municipio} />
          </Suspense>

          <RecentPhotos
            photos={recentPhotos}
            placeId={place.id}
            placeName={place.name}
            siteKey={contribSiteKey}
            lang={lang}
          />

          {offers.length > 0 && (
            <UntilTime at={offers.map(({ offer }) => offer.validTo).sort().at(-1)!}>
            <section
              aria-labelledby="avisos-do-dia"
              className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6"
            >
              <h2
                id="avisos-do-dia"
                className="font-display text-xl font-bold text-jalapao-text"
              >
                {t.common.offersTitle}
              </h2>
              <ul className="mt-3 divide-y divide-amber-200">
                {offers.map(({ offer, text }, index) => (
                  <UntilTime key={`${offer.validTo}-${index}`} at={offer.validTo}>
                  <li
                    className="py-3 first:pt-0 last:pb-0"
                  >
                    <p className="font-display text-lg font-bold text-jalapao-text">
                      <span lang={text.lang.title}>{text.title}</span>
                      {text.price && <span lang={text.lang.price}> · {text.price}</span>}
                    </p>
                    {text.body && (
                      <p lang={text.lang.body} className="mt-1 text-jalapao-text">{text.body}</p>
                    )}
                    <p className="mt-1 text-sm text-jalapao-textMuted">
                      {text.contact}
                      {text.meetingPoint && <span lang={text.lang.meetingPoint}> · {text.meetingPoint}</span>}
                      {' · '}
                      {interpolate(t.common.offersUntil, { time: fmtTimeBRT(new Date(offer.validTo)) })}
                      {offer.maxPax ? ` · ${interpolate(t.common.offersSpots, { count: offer.maxPax })}` : ''}
                    </p>
                    {text.original && (
                      <p className="mt-1 text-xs text-jalapao-textMuted">{t.offers.originalNote}</p>
                    )}
                  </li>
                  </UntilTime>
                ))}
              </ul>
            </section>
            </UntilTime>
          )}

          {/* Horário de funcionamento cadastrado: o mesmo que decide "Fechado
              agora" e que vai nos dados estruturados. Sem formato
              reconhecível, não aparece (nada inventado). */}
          {hoursLabel && (
            <section aria-labelledby="funcionamento" className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6">
              <h2 id="funcionamento" className="font-display text-xl font-bold text-jalapao-text">
                {t.detail.hoursTitle}
              </h2>
              <p className="mt-2 text-lg font-semibold text-jalapao-text">{hoursLabel}</p>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                {t.detail.hoursNote}
              </p>
            </section>
          )}

          {/* Melhor horário — só quando o roteiro indica um período de fato;
              "qualquer horário" não ajuda a decidir e parecia recomendação. */}
          {window && window.hint !== 'all_day' && (
            <section aria-labelledby="horario" className="rounded-2xl border border-jalapao-border bg-jalapao-cardWater p-5 sm:p-6">
              <h2 id="horario" className="font-display text-xl font-bold text-jalapao-text">
                {t.detail.bestTimeTitle}
              </h2>
              <p className="mt-2 text-lg font-semibold text-jalapao-secondaryDeep">{t.visitWindow[window.hint]}</p>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                {t.detail.bestTimeNote}
              </p>
            </section>
          )}

          {/* Perto daqui */}
          {nearby.length === 0 && (
            <section aria-labelledby="perto" className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
              <h2 id="perto" className="font-display text-xl font-bold text-jalapao-text">
                {t.detail.nearbyTitle}
              </h2>
              <p className="mt-2 font-semibold text-jalapao-text">
                {t.detail.nearbyNoneTitle}
              </p>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                {t.detail.nearbyNoneBody}{' '}
                <Link href="/atrativos#mapa-titulo" className="font-semibold text-jalapao-primaryDeep underline">
                  {t.detail.seeMap}
                </Link>
              </p>
            </section>
          )}
          {nearby.length > 0 && (
            <section aria-labelledby="perto">
              <h2 id="perto" className="font-display text-xl font-bold text-jalapao-text">
                {t.detail.nearbyTitle}
              </h2>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                {t.detail.nearbyNote}
              </p>
              <div className="mt-3">
                <RegiaoMapa markers={regionMarkers} anchorSlug={anchorSlug} />
              </div>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2" style={TRIOVIA_VARS}>
                {nearby.map((n) => {
                  const np = snap.places.find((p) => p.id === n.placeId);
                  const link = np ? mapLinkFor(np) : null;
                  const ratio = n.straightKm ? n.roadDistanceKm / n.straightKm : 0;
                  return (
                    <li key={n.placeId} className="border-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] p-4 shadow-[4px_4px_0_var(--triovia-mineral)]">
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          href={`/atrativos/${n.placeId}`}
                          className="font-display text-lg font-bold leading-snug text-jalapao-text underline-offset-2 hover:underline"
                        >
                          {attractionTitle({ id: n.placeId, name: n.name })}
                        </Link>
                        <span className="shrink-0">
                          <SituationBadge id={n.placeId} fallback={situations[n.placeId]} look="triovia" />
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1 text-sm">
                        {n.straightKm !== null && (
                          <li className="flex items-center gap-2 text-jalapao-text">
                            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M4 20 20 4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                            </svg>
                            {interpolate(t.map.straightKm, { km: fmtKm(n.straightKm) })}
                          </li>
                        )}
                        <li className="flex items-center gap-2 font-semibold text-jalapao-text">
                          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M8 3 5 21M16 3l3 18M12 5v2M12 11v2M12 17v2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
                          </svg>
                          {n.roadReliable
                            ? interpolate(t.detail.roadKm, { km: fmtKm(n.roadDistanceKm), minutes: n.travelTimeMin })
                            : t.detail.sandRoadWarn}
                        </li>
                        {n.roadReliable && (
                          <li className="flex items-center gap-2 text-jalapao-textMuted">
                            <span aria-hidden="true" className="w-4 text-center font-bold tracking-tighter text-[color:var(--triovia-quartz)]">
                              ···
                            </span>
                            {surfaceLabel[n.surface]}
                          </li>
                        )}
                      </ul>
                      {n.roadReliable && ratio >= 1.6 && (
                        <p className="mt-2 text-sm text-jalapao-warn">{t.detail.ratioWarn}</p>
                      )}
                      {link && (
                        <GpsSheet
                          name={attractionTitle({ id: n.placeId, name: n.name })}
                          url={link.url}
                          exact={link.exact}
                          className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 border-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] font-mono text-xs font-extrabold uppercase tracking-wider text-[color:var(--triovia-mineral)] shadow-[3px_3px_0_var(--triovia-mineral)] hover:translate-x-[1px] hover:translate-y-[1px]"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </article>
    </LiveSituationProvider>
  );
}

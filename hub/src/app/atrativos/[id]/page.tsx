import { projectMapMarkers } from '@/lib/map-projection';
import { resolveCanonicalRoadSlug } from '@/lib/jalapao-roads';
import { RegiaoMapa } from '@/components/atrativos/RegiaoMapa';
import { GpsSheet } from '@/components/atrativos/GpsSheet';

import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AttractionMedia } from '@/components/atrativos/AttractionMedia';
import {
  LastActivityShort,
  LiveSituationProvider,
  SituationBadge,
  SituationPanel,
} from '@/components/atrativos/LiveSituation';
import { buildTouristAttractionJsonLd, serializeJsonLd } from '@/lib/attraction-seo';
import { resolveNearbyPlaces } from '@/lib/nearby-places';
import {
  HERO_PHOTO_THUMB,
  attractionDescription,
  attractionMetaDescription,
  attractionTitle,
  buildSituationMap,
  findPublicAttraction,
  isPublicAttraction,
  mapLinkFor,
  municipioFor,
  operatingHoursLabel,
  photoLicense,
  pickAttractionVisual,
  placeCopyFor,
  responsibleVisitTips,
  typeLabel,
  visitWindowFor,
} from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { placeSubtitle } from '@/lib/place-media';
import { requestSiteUrl } from '@/lib/site-url';
import { PLACE_TYPE_CONFIG } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** Uma carga por requisição, compartilhada entre metadata e página. */
const loadSnapshot = cache(loadPublicAttractionsSnapshot);

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const snap = await loadSnapshot();
  const place = findPublicAttraction(snap.places, params.id);
  // Local inexistente ou bloqueado pela governança: metadado neutro, sem nome.
  if (!place) return { title: 'Atrativo não encontrado', robots: { index: false } };

  const siteUrl = requestSiteUrl();
  const title = attractionTitle(place);
  const description = attractionMetaDescription(place);
  const visual = pickAttractionVisual(place, HERO_PHOTO_THUMB);
  return {
    title,
    description,
    ...(siteUrl ? { alternates: { canonical: `${siteUrl}/atrativos/${encodeURIComponent(place.id)}` } } : {}),
    openGraph: {
      title: `${title} · Jalapão`,
      description,
      locale: 'pt_BR',
      type: 'article',
      ...(visual.kind === 'photo' ? { images: [{ url: visual.url, alt: `Foto de ${title}` }] } : {}),
    },
    twitter: {
      card: visual.kind === 'photo' ? 'summary_large_image' : 'summary',
      title,
      description,
    },
  };
}

const fmtKm = (km: number) => km.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export default async function AtrativoPage({ params }: { params: { id: string } }) {
  const snap = await loadSnapshot();
  const place = findPublicAttraction(snap.places, params.id);
  if (!place) notFound();

  const title = attractionTitle(place);
  const subtitle = placeSubtitle(place.id);
  const municipio = municipioFor(place.id);
  const copy = placeCopyFor(place.id);
  const description = attractionDescription(place.id);
  const visual = pickAttractionVisual(place, HERO_PHOTO_THUMB);
  const license = photoLicense(place.id);
  // Situação de todos os publicáveis: a da página + a de "Perto daqui" (mesma régua do índice).
  const situations = buildSituationMap(snap.places, snap.todayVisits, undefined, snap.todayReservations);
  const situation = situations[place.id];
  const window = visitWindowFor(place.name);
  const tips = responsibleVisitTips(place.type);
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
  const jsonLd = buildTouristAttractionJsonLd(place, { visual, siteUrl: requestSiteUrl() });
  const hoursLabel = operatingHoursLabel(place.operating_hours);

  return (
    <LiveSituationProvider
      initial={initial}
      initialUpdatedAt={snap.generatedAt.toISOString()}
    >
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
              alt={visual.kind === 'photo' ? `Foto de ${title}` : `${typeLabel(place.type)}: ${title}`}
              priority
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-0">
              <div className="mx-auto max-w-4xl px-4 pb-6 sm:px-6 sm:pb-10">
                <p className="text-sm font-semibold uppercase tracking-wide text-white/90">
                  {typeLabel(place.type)}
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
                  className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <SituationBadge id={place.id} fallback={situation} />
                  <LastActivityShort id={place.id} fallback={situation} />
                </a>
              </div>
            </div>
          </div>
          {visual.kind === 'photo' && visual.credit && (
            <p className="mx-auto max-w-4xl px-4 pt-2 text-right text-xs text-jalapao-textMuted sm:px-6">
              Foto: {visual.credit}
              {license && ` · ${license}`}
            </p>
          )}
        </header>

        <div className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6">
          <nav aria-label="Navegação">
            <Link
              href="/atrativos"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg text-sm font-semibold text-jalapao-primaryDeep underline-offset-4 hover:underline"
            >
              <span aria-hidden="true">←</span> Todos os atrativos
            </Link>
          </nav>

          {/* Texto convidativo (AIDA) */}
          <section aria-labelledby="sobre" className="space-y-4">
            <h2 id="sobre" className="font-display text-2xl font-bold text-jalapao-text sm:text-3xl">
              {copy?.chamada ?? 'Sobre o lugar'}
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
                  <span className="font-semibold text-jalapao-text">Para quem: </span>
                  {copy.para_quem}
                </p>
              </>
            ) : (
              description && <p className="text-lg leading-relaxed text-jalapao-text">{description}</p>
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

          {/* Horário de funcionamento cadastrado: o mesmo que decide "Fechado
              agora" e que vai nos dados estruturados. Sem formato
              reconhecível, não aparece (nada inventado). */}
          {hoursLabel && (
            <section aria-labelledby="funcionamento" className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6">
              <h2 id="funcionamento" className="font-display text-xl font-bold text-jalapao-text">
                Horário de funcionamento
              </h2>
              <p className="mt-2 text-lg font-semibold text-jalapao-text">{hoursLabel}</p>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                Horário de Brasília, conforme cadastro do local. Pode mudar em feriados e na época de chuvas.
              </p>
            </section>
          )}

          {/* Melhor horário — só quando o roteiro indica um período de fato;
              "qualquer horário" não ajuda a decidir e parecia recomendação. */}
          {window && window.hint !== 'all_day' && (
            <section aria-labelledby="horario" className="rounded-2xl border border-jalapao-border bg-jalapao-cardWater p-5 sm:p-6">
              <h2 id="horario" className="font-display text-xl font-bold text-jalapao-text">
                Melhor horário
              </h2>
              <p className="mt-2 text-lg font-semibold text-jalapao-secondaryDeep">{window.label}</p>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                Indicação geral dos roteiros do território. Confirme o funcionamento com o local ou com seu condutor.
              </p>
            </section>
          )}

          {/* Visita responsável */}
          <section aria-labelledby="responsavel" className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6">
            <h2 id="responsavel" className="font-display text-xl font-bold text-jalapao-text">
              Como visitar com responsabilidade
            </h2>
            <ul className="mt-3 space-y-2">
              {tips.map((t) => (
                <li key={t} className="flex gap-3 text-base text-jalapao-text">
                  <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-jalapao-primary" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Convite + mapa */}
          <section aria-labelledby="convite" className="rounded-2xl bg-jalapao-primaryDeep p-6 text-white sm:p-8">
            <h2 id="convite" className="font-display text-2xl font-bold">
              Planeje sua visita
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
                Busca pelo nome do lugar. Confirme o caminho com seu condutor: no Jalapão, muitos acessos são por estrada de areia.
              </p>
            )}
          </section>

          {/* Perto daqui */}
          {nearby.length === 0 && (
            <section aria-labelledby="perto" className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
              <h2 id="perto" className="font-display text-xl font-bold text-jalapao-text">
                Na região deste atrativo
              </h2>
              <p className="mt-2 font-semibold text-jalapao-text">
                Nenhum outro atrativo público cadastrado neste corredor de estrada.
              </p>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                Isso não quer dizer que não haja nada para ver — só que não temos registro de outros atrativos
                aqui.{' '}
                <Link href="/atrativos#mapa-titulo" className="font-semibold text-jalapao-primaryDeep underline">
                  Ver o mapa do Jalapão
                </Link>
              </p>
            </section>
          )}
          {nearby.length > 0 && (
            <section aria-labelledby="perto">
              <h2 id="perto" className="font-display text-xl font-bold text-jalapao-text">
                Perto daqui
              </h2>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                Outros atrativos públicos do mesmo corredor de estrada. Listar não é recomendar.
              </p>
              <div className="mt-3">
                <RegiaoMapa markers={regionMarkers} anchorSlug={anchorSlug} />
              </div>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {nearby.map((n) => (
                  <li key={n.placeId}>
                    <Link
                      href={`/atrativos/${n.placeId}`}
                      className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-jalapao-border bg-jalapao-surface p-4 hover:border-jalapao-borderStrong"
                    >
                      <span>
                        <span className="block font-semibold text-jalapao-text">
                          {attractionTitle({ id: n.placeId, name: n.name })}
                        </span>
                        <span className="block text-sm text-jalapao-textMuted">
                          {typeLabel(n.type)}
                          {n.straightKm !== null && ` · ${fmtKm(n.straightKm)} km em linha reta`}
                        </span>
                        <span className="block text-sm text-jalapao-text">
                          {n.roadReliable
                            ? `${fmtKm(n.roadDistanceKm)} km pela estrada — aprox. ${n.travelTimeMin} min`
                            : 'Tempo pela estrada indisponível'}
                        </span>
                      </span>
                      <span className="shrink-0">
                        <SituationBadge id={n.placeId} fallback={situations[n.placeId]} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </article>
    </LiveSituationProvider>
  );
}

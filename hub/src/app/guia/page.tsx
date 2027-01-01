import type { Metadata } from 'next';
import Link from 'next/link';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { LiveSituationProvider, SituationBadge, UpdatedAt } from '@/components/atrativos/LiveSituation';
import { fetchActivePublicOffers, type PublicDailyOffer } from '@/lib/daily-offers';
import { AtrativosLanguageToggle } from '@/components/atrativos/AtrativosLang';
import { ATRATIVOS_I18N, interpolate, type AtrativosLang } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { localizeOffer } from '@/lib/offer-i18n';
import { SITE_I18N } from '@/lib/site-i18n';
import { guideOrder, guideSummary } from '@/lib/portal';
import { buildAttractionIndex, type AttractionCard } from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { fmtTimeBRT } from '@/lib/tz';

/** Datas do PocketBase vêm com espaço no lugar do "T". */
function timeOf(value: string): string {
  return fmtTimeBRT(new Date(value.replace(' ', 'T')));
}

export function generateMetadata(): Metadata {
  const t = SITE_I18N[currentAtrativosLang()].guide;
  return { title: t.metaTitle, description: t.metaDescription };
}

export const dynamic = 'force-dynamic';

/** "1 pessoa", "2 pessoas": a lista é lida em voz alta por guias, sem "(s)". */
function plural(n: number, one: string, many: string): string {
  return interpolate(n === 1 ? one : many, { count: n });
}

const UNMEASURED = new Set(['sem_registro', 'fechado']);

function GuideList({ cards, lang }: { cards: AttractionCard[]; lang: AtrativosLang }) {
  const t = SITE_I18N[lang].guide;
  return (
    <ul className="mt-3 divide-y divide-jalapao-border overflow-hidden rounded-2xl border border-jalapao-border bg-jalapao-surface">
      {cards.map((c) => (
        <li key={c.id} className="px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/atrativos/${c.id}`} className="font-semibold hover:underline">
                {c.title}
              </Link>
              <p className="text-xs text-jalapao-textMuted">
                {ATRATIVOS_I18N[lang].placeType[c.type].singular}
                {c.municipio ? ` · ${c.municipio}` : ''}
              </p>
            </div>
            <div className="shrink-0">
              <SituationBadge id={c.id} fallback={c.situation} />
            </div>
          </div>
          <p className="mt-1 text-sm tabular-nums text-jalapao-textMuted">
            {c.situation.queueGroups > 0
              ? interpolate(t.queue, {
                  groups: plural(c.situation.queueGroups, t.groupOne, t.groupMany),
                  people: plural(c.situation.queuePax, t.personOne, t.personMany),
                })
              : t.noQueue}
            {c.situation.lastActivityAt
              ? ` · ${interpolate(t.lastRecord, { time: timeOf(c.situation.lastActivityAt) })}`
              : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Header({ lang }: { lang: AtrativosLang }) {
  const t = SITE_I18N[lang];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link href="/" className="text-sm font-semibold text-jalapao-primaryDeep hover:underline">
        {t.common.backHome}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/fila"
          className="inline-flex min-h-[44px] items-center rounded-full border border-jalapao-border px-4 text-sm font-semibold"
        >
          {t.guide.checkTicket}
        </Link>
        <AtrativosLanguageToggle />
      </div>
    </div>
  );
}

export default async function GuiaPage() {
  const lang = currentAtrativosLang();
  const t = SITE_I18N[lang].guide;
  let snap;
  try {
    snap = await loadPublicAttractionsSnapshot();
  } catch {
    return (
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground px-4 py-10 text-jalapao-text">
        <div className="mx-auto max-w-4xl">
          <Header lang={lang} />
          <h1 className="mt-4 font-display text-3xl font-bold">{t.title}</h1>
          <p className="mt-3">
            {t.offline}
          </p>
        </div>
      </main>
    );
  }

  const cards = guideOrder(
    buildAttractionIndex(snap.places, snap.todayVisits, undefined, snap.todayReservations, lang),
  );
  const summary = guideSummary(cards);
  const measured = cards.filter((c) => !UNMEASURED.has(c.situation.level));
  const unmeasured = cards.filter((c) => UNMEASURED.has(c.situation.level));
  const initial = Object.fromEntries(cards.map((c) => [c.id, c.situation]));

  let offers: PublicDailyOffer[] = [];
  try {
    offers = await fetchActivePublicOffers(snap.places, 'guide_feed');
  } catch {
    // ofertas são complemento: sem elas a lista continua valendo
  }

  return (
    <LiveSituationProvider initial={initial} initialUpdatedAt={snap.generatedAt.toISOString()}>
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground text-jalapao-text">
        <div className="mx-auto max-w-4xl px-4 pb-14 pt-8 sm:px-6">
          <Header lang={lang} />
          <h1 className="mt-4 font-display text-3xl font-bold sm:text-4xl">{t.title}</h1>
          <p className="mt-2 text-jalapao-textMuted">
            {interpolate(t.summary, { withQueue: summary.withQueue, total: summary.total })}
            {summary.queuePax > 0 ? ` (${plural(summary.queuePax, t.waitingOne, t.waitingMany)})` : ''}
            {summary.full > 0 ? ` · ${plural(summary.full, t.fullOne, t.fullMany)}` : ''}.
          </p>
          <div className="mt-1 text-sm text-jalapao-textMuted">
            <UpdatedAt />
          </div>

          {offers.length > 0 && (
            <section aria-labelledby="ofertas" className="mt-6">
              <h2 id="ofertas" className="font-display text-xl font-bold">{t.offersTitle}</h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {offers.map((o) => ({ o, text: localizeOffer(o, lang) })).map(({ o, text }) => (
                  <li
                    key={`${o.place.placeId}-${o.title}-${o.validFrom}`}
                    className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-4 text-sm"
                  >
                    <p lang={text.lang.title} className="font-semibold">{text.title}</p>
                    <p className="text-jalapao-textMuted">
                      {o.place.name}
                      {text.price && <span lang={text.lang.price}> · {text.price}</span>}
                    </p>
                    {text.body && <p lang={text.lang.body} className="mt-1">{text.body}</p>}
                    <p className="mt-1 text-xs text-jalapao-textMuted">
                      {interpolate(t.offerUntil, { time: timeOf(o.validTo) })} · {text.contact}
                      {text.meetingPoint && <span lang={text.lang.meetingPoint}> · {text.meetingPoint}</span>}
                    </p>
                    {text.original && (
                      <p className="mt-1 text-xs text-jalapao-textMuted">{ATRATIVOS_I18N[lang].offers.originalNote}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="situacao" className="mt-6">
            <h2 id="situacao" className="font-display text-xl font-bold">{t.measuredTitle}</h2>
            {measured.length === 0 ? (
              <p className="mt-2 text-sm text-jalapao-textMuted">
                {t.noneMeasured}
              </p>
            ) : (
              <GuideList cards={measured} lang={lang} />
            )}
          </section>

          {unmeasured.length > 0 && (
            <details className="mt-6">
              <summary className="cursor-pointer font-semibold">
                {interpolate(t.unmeasured, { count: unmeasured.length })}
              </summary>
              <p className="mt-2 text-sm text-jalapao-textMuted">
                {t.unmeasuredNote}
              </p>
              <GuideList cards={unmeasured} lang={lang} />
            </details>
          )}

          <p className="mt-6 text-sm">
            <Link href="/atrativos?aba=hospedagem#lista" className="font-semibold text-jalapao-primaryDeep hover:underline">
              {t.hospitalityLink}
            </Link>
          </p>
        </div>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </LiveSituationProvider>
  );
}

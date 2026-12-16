import type { Metadata } from 'next';
import Link from 'next/link';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { LiveSituationProvider, SituationBadge, UpdatedAt } from '@/components/atrativos/LiveSituation';
import { fetchActivePublicOffers, type PublicDailyOffer } from '@/lib/daily-offers';
import { guideOrder, guideSummary } from '@/lib/portal';
import { buildAttractionIndex, type AttractionCard } from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { fmtTimeBRT } from '@/lib/tz';

/** Datas do PocketBase vêm com espaço no lugar do "T". */
function timeOf(value: string): string {
  return fmtTimeBRT(new Date(value.replace(' ', 'T')));
}

export const metadata: Metadata = {
  title: 'Visão do guia — Jalapão Monitor',
  description: 'Filas e situação de todos os atrativos do Jalapão numa lista curta, com as ofertas do dia.',
};

export const dynamic = 'force-dynamic';

/** "1 pessoa", "2 pessoas": a lista é lida em voz alta por guias, sem "(s)". */
function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const UNMEASURED = new Set(['sem_registro', 'fechado']);

function GuideList({ cards }: { cards: AttractionCard[] }) {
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
                {c.typeLabel}
                {c.municipio ? ` · ${c.municipio}` : ''}
              </p>
            </div>
            <div className="shrink-0">
              <SituationBadge id={c.id} fallback={c.situation} />
            </div>
          </div>
          <p className="mt-1 text-sm tabular-nums text-jalapao-textMuted">
            {c.situation.queueGroups > 0
              ? `Fila: ${plural(c.situation.queueGroups, 'grupo', 'grupos')}, ${plural(c.situation.queuePax, 'pessoa', 'pessoas')}`
              : 'Sem fila'}
            {c.situation.lastActivityAt ? ` · último registro ${timeOf(c.situation.lastActivityAt)}` : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Header() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link href="/" className="text-sm font-semibold text-jalapao-primaryDeep hover:underline">
        ← Início · trocar perfil
      </Link>
      <Link
        href="/fila"
        className="inline-flex min-h-[44px] items-center rounded-full border border-jalapao-border px-4 text-sm font-semibold"
      >
        Consultar senha de um grupo
      </Link>
    </div>
  );
}

export default async function GuiaPage() {
  let snap;
  try {
    snap = await loadPublicAttractionsSnapshot();
  } catch {
    return (
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground px-4 py-10 text-jalapao-text">
        <div className="mx-auto max-w-4xl">
          <Header />
          <h1 className="mt-4 font-display text-3xl font-bold">Visão do guia</h1>
          <p className="mt-3">
            Sem conexão com o servidor agora. Os números não são mostrados para não parecerem medida. Tente de
            novo em alguns minutos.
          </p>
        </div>
      </main>
    );
  }

  const cards = guideOrder(
    buildAttractionIndex(snap.places, snap.todayVisits, undefined, snap.todayReservations),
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
          <Header />
          <h1 className="mt-4 font-display text-3xl font-bold sm:text-4xl">Visão do guia</h1>
          <p className="mt-2 text-jalapao-textMuted">
            Maiores filas primeiro. {summary.withQueue} de {summary.total} atrativos com fila agora
            {summary.queuePax > 0 ? ` (${plural(summary.queuePax, 'pessoa esperando', 'pessoas esperando')})` : ''}
            {summary.full > 0 ? ` · ${plural(summary.full, 'lotado', 'lotados')}` : ''}.
          </p>
          <div className="mt-1 text-sm text-jalapao-textMuted">
            <UpdatedAt />
          </div>

          {offers.length > 0 && (
            <section aria-labelledby="ofertas" className="mt-6">
              <h2 id="ofertas" className="font-display text-xl font-bold">Ofertas do dia</h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {offers.map((o) => (
                  <li
                    key={`${o.place.placeId}-${o.title}-${o.validFrom}`}
                    className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-4 text-sm"
                  >
                    <p className="font-semibold">{o.title}</p>
                    <p className="text-jalapao-textMuted">
                      {o.place.name}
                      {o.priceText ? ` · ${o.priceText}` : ''}
                    </p>
                    {o.body && <p className="mt-1">{o.body}</p>}
                    <p className="mt-1 text-xs text-jalapao-textMuted">
                      Até {timeOf(o.validTo)} · {o.contactLabel}
                      {o.meetingPoint ? ` · ${o.meetingPoint}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="situacao" className="mt-6">
            <h2 id="situacao" className="font-display text-xl font-bold">Atrativos com registro hoje</h2>
            {measured.length === 0 ? (
              <p className="mt-2 text-sm text-jalapao-textMuted">
                Nenhum atrativo registrou movimento recente. Isso não quer dizer vazio: pode ser falta de medição.
              </p>
            ) : (
              <GuideList cards={measured} />
            )}
          </section>

          {unmeasured.length > 0 && (
            <details className="mt-6">
              <summary className="cursor-pointer font-semibold">
                {unmeasured.length} sem registro recente ou fechados
              </summary>
              <p className="mt-2 text-sm text-jalapao-textMuted">
                Sem medição não é sinal de espaço livre. Confirme no local ou com outros guias.
              </p>
              <GuideList cards={unmeasured} />
            </details>
          )}

          <p className="mt-6 text-sm">
            <Link href="/atrativos?aba=hospedagem#lista" className="font-semibold text-jalapao-primaryDeep hover:underline">
              Pousadas e restaurantes no mapa
            </Link>
          </p>
        </div>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </LiveSituationProvider>
  );
}

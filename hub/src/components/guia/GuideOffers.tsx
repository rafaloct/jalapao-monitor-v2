'use client';

/**
 * Ofertas do dia para guias. A página fica aberta por horas: a oferta que
 * vence some com a atualização ao vivo, sem esperar recarregar.
 */

import { useEffect, useState } from 'react';
import { GuideLink } from '@/components/guia/GuideLink';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { useLiveSituations } from '@/components/atrativos/LiveSituation';
import { interpolate } from '@/lib/atrativos-i18n';
import type { PublicDailyOffer } from '@/lib/daily-offers';
import { localizeOffer } from '@/lib/offer-i18n';
import { guideCardHref } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';
import { fmtTimeBRT } from '@/lib/tz';

/** Datas do PocketBase vêm com espaço no lugar do "T". */
const pbTime = (value: string) => new Date(value.replace(' ', 'T'));

export function GuideOffers({
  offers,
  linkable,
}: {
  /** `null` = a consulta falhou: não é o mesmo que não haver oferta. */
  offers: PublicDailyOffer[] | null;
  /** Locais com ficha pública; pousada e restaurante não têm. */
  linkable: string[];
}) {
  const { lang, t: a } = useAtrativosLang();
  const t = SITE_I18N[lang].guide;
  const live = useLiveSituations();
  // Sem sinal o dado para, mas o relógio do aparelho segue: a oferta vence do mesmo jeito.
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  const now = Math.max(clock, Date.parse(live?.updatedAt ?? '') || 0);
  const active = offers?.filter((o) => !(pbTime(o.validTo).getTime() < now)) ?? [];

  return (
    <section aria-labelledby="ofertas">
      <h2 id="ofertas" className="font-display text-xl font-bold">
        {t.offersTitle}
      </h2>
      {active.length === 0 ? (
        <p className="mt-1 text-sm text-jalapao-textMuted">{offers === null ? t.offersFailed : live?.stale ? t.offersNoneStale : t.offersNone}</p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          {active.map((o) => {
            const text = localizeOffer(o, lang);
            return (
              <li key={`${o.place.placeId}-${o.title}-${o.validFrom}`} className="panel p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 lang={text.lang.title} className="font-semibold">
                    {text.title}
                  </h3>
                  <p className="shrink-0 text-sm font-semibold tabular-nums text-jalapao-primaryDeep">
                    {interpolate(t.offerUntil, { time: fmtTimeBRT(pbTime(o.validTo)) })}
                  </p>
                </div>
                {linkable.includes(o.place.placeId) ? (
                  <GuideLink
                    href={guideCardHref(o.place.placeId)}
                    className="inline-flex min-h-[44px] items-center text-sm font-semibold text-jalapao-primaryDeep underline underline-offset-4"
                  >
                    {o.place.name}
                  </GuideLink>
                ) : (
                  <p className="mt-1 text-sm">{o.place.name}</p>
                )}
                {(text.price || o.maxPax) && (
                  <p className="text-sm">
                    {text.price && <span lang={text.lang.price}>{text.price}</span>}
                    {text.price && o.maxPax ? ' · ' : ''}
                    {o.maxPax ? interpolate(a.common.offersSpots, { count: o.maxPax }) : ''}
                  </p>
                )}
                {text.body && (
                  <p lang={text.lang.body} className="mt-1 text-sm">
                    {text.body}
                  </p>
                )}
                <p className="mt-1 text-sm text-jalapao-textMuted">
                  {text.contact}
                  {text.meetingPoint && <span lang={text.lang.meetingPoint}> · {text.meetingPoint}</span>}
                </p>
                {text.original && <p className="mt-1 text-xs text-jalapao-textMuted">{a.offers.originalNote}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

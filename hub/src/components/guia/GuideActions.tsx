'use client';

import Link from 'next/link';
import { BedDouble, Map, Ticket } from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { OnlineLink } from '@/components/guia/OnlineLink';
import { GUIDE_ORIGIN } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';

/** Próximas ações do guia: a senha do grupo é a principal; mapa e hospedagem completam o roteiro. */
export function GuideActions() {
  const { lang, t: a } = useAtrativosLang();
  const t = SITE_I18N[lang].guide;
  return (
    <nav aria-label={t.actionsTitle} className="grid grid-cols-2 gap-2 lg:grid-cols-1">
      <OnlineLink
        href={`/fila?de=${GUIDE_ORIGIN}`}
        label={t.checkTicket}
        className="btn-primary col-span-2 min-h-[48px] text-base lg:col-span-1"
        noticeClassName="col-span-2 lg:col-span-1"
      >
        <Ticket aria-hidden="true" size={20} />
        {t.checkTicket}
      </OnlineLink>
      <Link href={`/atrativos?de=${GUIDE_ORIGIN}#mapa`} className="btn-secondary min-h-[48px]">
        <Map aria-hidden="true" size={18} className="shrink-0" />
        {a.index.mapTitle}
      </Link>
      <Link href={`/atrativos?aba=hospedagem&de=${GUIDE_ORIGIN}#lista`} className="btn-secondary min-h-[48px]">
        <BedDouble aria-hidden="true" size={18} className="shrink-0" />
        {t.hospitalityLink}
      </Link>
    </nav>
  );
}

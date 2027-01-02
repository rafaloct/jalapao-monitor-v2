import Link from 'next/link';
import { BedDouble, Map, Ticket } from 'lucide-react';
import { ATRATIVOS_I18N, type AtrativosLang } from '@/lib/atrativos-i18n';
import { GUIDE_ORIGIN } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';

/** Próximas ações do guia: a senha do grupo é a principal; mapa e hospedagem completam o roteiro. */
export function GuideActions({ lang }: { lang: AtrativosLang }) {
  const t = SITE_I18N[lang].guide;
  return (
    <nav aria-label={t.actionsTitle} className="grid grid-cols-2 gap-2 lg:grid-cols-1">
      <Link href={`/fila?de=${GUIDE_ORIGIN}`} className="btn-primary col-span-2 min-h-[48px] text-base lg:col-span-1">
        <Ticket aria-hidden="true" size={20} />
        {t.checkTicket}
      </Link>
      <Link href="/atrativos#mapa" className="btn-secondary min-h-[48px]">
        <Map aria-hidden="true" size={18} className="shrink-0" />
        {ATRATIVOS_I18N[lang].index.mapTitle}
      </Link>
      <Link href="/atrativos?aba=hospedagem#lista" className="btn-secondary min-h-[48px]">
        <BedDouble aria-hidden="true" size={18} className="shrink-0" />
        {t.hospitalityLink}
      </Link>
    </nav>
  );
}

import Link from 'next/link';
import { AtrativosLanguageToggle } from '@/components/atrativos/AtrativosLang';
import { ATRATIVOS_I18N, type AtrativosLang } from '@/lib/atrativos-i18n';
import { SITE_I18N } from '@/lib/site-i18n';

/** Topo igual em todos os estados (com dados, carregando, sem servidor): a saída nunca some. */
export function GuideHeader({ lang }: { lang: AtrativosLang }) {
  const t = SITE_I18N[lang];
  return (
    <header>
      <a href="#atrativos" className="skip-link">
        {ATRATIVOS_I18N[lang].common.skipLink}
      </a>
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center text-sm font-semibold text-jalapao-primaryDeep underline-offset-4 hover:underline"
        >
          {t.common.backHome}
        </Link>
        <AtrativosLanguageToggle />
      </div>
      <h1 className="mt-4 font-display text-3xl font-bold leading-tight sm:text-4xl">{t.guide.title}</h1>
      <p className="mt-1 max-w-2xl text-base text-jalapao-textMuted">{t.guide.lead}</p>
    </header>
  );
}

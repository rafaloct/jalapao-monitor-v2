'use client';

import { AtrativosLanguageToggle, useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { OnlineLink } from '@/components/guia/OnlineLink';
import { SITE_I18N } from '@/lib/site-i18n';

/** Topo igual em todos os estados (com dados, carregando, sem servidor): a saída nunca some. */
export function GuideHeader() {
  const { lang, t: a } = useAtrativosLang();
  const t = SITE_I18N[lang];
  return (
    <header>
      <a href="#atrativos" className="skip-link">
        {a.common.skipLink}
      </a>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <OnlineLink
          href="/"
          label={t.common.backHome.replace(/^← /, '')}
          noticeClassName="order-last mt-2 w-full"
          className="inline-flex min-h-[44px] min-w-0 flex-1 items-center text-sm font-semibold text-jalapao-primaryDeep underline-offset-4 hover:underline"
        >
          {t.common.backHome}
        </OnlineLink>
        <AtrativosLanguageToggle />
      </div>
      <h1 className="mt-4 font-display text-3xl font-bold leading-tight sm:text-4xl">{t.guide.title}</h1>
      <p className="mt-1 max-w-2xl text-base text-jalapao-textMuted">{t.guide.lead}</p>
    </header>
  );
}

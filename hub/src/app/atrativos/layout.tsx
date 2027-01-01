import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { AtrativosLanguageToggle } from '@/components/atrativos/AtrativosLang';
import { ATRATIVOS_I18N, OG_LOCALE } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { isTouristAppHost } from '@/lib/portal';
import { ContribOutbox } from '@/components/atrativos/ContribOutbox';
import { publicContribSiteKey } from '@/lib/contrib/config';
import { AtrativosServiceWorker } from '@/components/atrativos/AtrativosServiceWorker';
import { BrandLogos } from '@/components/BrandLogos';
import { PROJECT_CREDIT } from '@/lib/brand';
import { TWA_MANIFEST_PATH } from '@/lib/tourist-twa';
import {
  PRIVACY_PATH,
  RESEARCH_PARTNER,
  TERMS_PATH,
  TRIOVIA_CNPJ,
  TRIOVIA_LEGAL_NAME,
} from '@/lib/legal-identity';

export function generateMetadata(): Metadata {
  const lang = currentAtrativosLang();
  const t = ATRATIVOS_I18N[lang].meta;
  return {
    title: { default: t.indexTitle, template: `%s · ${t.siteTitle}` },
    description: t.indexDescription,
    openGraph: {
      title: t.siteTitle,
      description: t.ogDescription,
      locale: OG_LOCALE[lang],
      type: 'website',
      images: [{ url: '/og-atrativos.png', width: 1200, height: 630, alt: t.siteTitle }],
    },
    // App do turista (TWA, #268): manifesto próprio, com escopo /atrativos.
    manifest: TWA_MANIFEST_PATH,
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#9C4A1E',
};

export default function AtrativosLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = currentAtrativosLang();
  const t = ATRATIVOS_I18N[lang].common;
  const credits = ATRATIVOS_I18N[lang].institutional;
  // No host do app do turista (TWA) a raiz redireciona para /atrativos:
  // o link "Início" voltaria para a mesma página.
  const showHome = !isTouristAppHost(headers().get('host'), process.env.TWA_PUBLIC_HOST);
  const contribSiteKey = publicContribSiteKey();
  return (
    <div className="flex min-h-screen flex-col bg-jalapao-ground text-jalapao-text">
      <a href="#conteudo" className="skip-link">
        {t.skipLink}
      </a>
      <header className="border-b border-jalapao-border bg-jalapao-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link
            href="/atrativos"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg font-display text-lg font-bold text-jalapao-primaryDeep"
          >
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-jalapao-primary" />
            {t.brandName}
          </Link>
          <div className="flex items-center gap-3">
            {showHome && (
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-sm font-semibold text-jalapao-primaryDeep underline decoration-jalapao-primary/40 underline-offset-2"
              >
                {t.homeLink}
              </Link>
            )}
            {/* v1 TWA (#268): escopo só /atrativos; /fila fica fora do app. */}
            <AtrativosLanguageToggle />
          </div>
        </div>
      </header>
      {contribSiteKey && <ContribOutbox siteKey={contribSiteKey} lang={lang} />}
      <main id="conteudo" className="flex-1">
        {children}
      </main>
      <footer className="border-t border-jalapao-border bg-jalapao-surface">
        <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-sm text-jalapao-textMuted sm:px-6">
          <BrandLogos className="mb-1" />
          <p>{t.footerProject}</p>
          <p>
            {credits.responsible}: {TRIOVIA_LEGAL_NAME} (TrioVia), CNPJ {TRIOVIA_CNPJ}.{' '}
            {RESEARCH_PARTNER} — {credits.partner}.
          </p>
          <p>{t.footerDisclaimer}</p>
          <p>
            <a href={PRIVACY_PATH} className="underline decoration-jalapao-primary/40 underline-offset-2">
              {credits.privacyPolicy}
            </a>
            {' · '}
            <a href={TERMS_PATH} className="underline decoration-jalapao-primary/40 underline-offset-2">
              {credits.termsOfUse}
            </a>
          </p>
          <p className="text-xs">{PROJECT_CREDIT[lang]}</p>
        </div>
      </footer>
      <AtrativosServiceWorker />
    </div>
  );
}

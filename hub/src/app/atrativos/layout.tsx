import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { AtrativosLanguageToggle, AtrativosLangProvider } from '@/components/atrativos/AtrativosLang';
import { ATRATIVOS_I18N } from '@/lib/atrativos-i18n';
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
import type { AtrativosLang } from '@/lib/atrativos-i18n';

export const metadata: Metadata = {
  title: {
    default: 'Atrativos do Jalapão — situação agora e como visitar',
    template: '%s · Atrativos do Jalapão',
  },
  description:
    'Fervedouros, cachoeiras, serras e dunas do Território do Jalapão (TO): veja a situação agora, o melhor horário e como visitar com responsabilidade.',
  openGraph: {
    title: 'Atrativos do Jalapão',
    description:
      'Situação agora, melhor horário e como visitar com responsabilidade os atrativos do Território do Jalapão.',
    locale: 'pt_BR',
    type: 'website',
  },
  // App do turista (TWA, #268): manifesto próprio, com escopo /atrativos.
  manifest: TWA_MANIFEST_PATH,
};

const TERMS_LABEL: Record<AtrativosLang, string> = {
  pt: 'Termos de uso',
  en: 'Terms of use',
  es: 'Términos de uso',
};

const PRIVACY_LABEL: Record<AtrativosLang, string> = {
  pt: 'Política de privacidade',
  en: 'Privacy policy',
  es: 'Política de privacidad',
};

// Identidade legal no rodapé (#268): TrioVia responsável pela plataforma;
// UFT/NERUDS parceira de pesquisa (razão social/CNPJ em lib/legal-identity).
const RESPONSIBLE_LABEL: Record<AtrativosLang, string> = {
  pt: 'Responsável pela plataforma',
  en: 'Platform operator',
  es: 'Responsable de la plataforma',
};

const RESEARCH_PARTNER_LABEL: Record<AtrativosLang, string> = {
  pt: 'parceira de pesquisa',
  en: 'research partner',
  es: 'socia de investigación',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#9C4A1E',
};

export default function AtrativosLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = currentAtrativosLang();
  const t = ATRATIVOS_I18N[lang].common;
  // No host do app do turista (TWA) a raiz redireciona para /atrativos:
  // o link "Início" voltaria para a mesma página.
  const showHome = !isTouristAppHost(headers().get('host'), process.env.TWA_PUBLIC_HOST);
  const contribSiteKey = publicContribSiteKey();
  return (
    <AtrativosLangProvider lang={lang}>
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
              {RESPONSIBLE_LABEL[lang]}: {TRIOVIA_LEGAL_NAME} (TrioVia), CNPJ {TRIOVIA_CNPJ}.{' '}
              {RESEARCH_PARTNER} — {RESEARCH_PARTNER_LABEL[lang]}.
            </p>
            <p>{t.footerDisclaimer}</p>
            <p>
              <a href={PRIVACY_PATH} className="underline decoration-jalapao-primary/40 underline-offset-2">
                {PRIVACY_LABEL[lang]}
              </a>
              {' · '}
              <a href={TERMS_PATH} className="underline decoration-jalapao-primary/40 underline-offset-2">
                {TERMS_LABEL[lang]}
              </a>
            </p>
            <p className="text-xs">{PROJECT_CREDIT[lang]}</p>
          </div>
        </footer>
        <AtrativosServiceWorker />
      </div>
    </AtrativosLangProvider>
  );
}

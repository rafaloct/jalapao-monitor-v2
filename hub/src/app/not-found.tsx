import { headers } from 'next/headers';
import Link from 'next/link';
import { AtrativosLanguageToggle } from '@/components/atrativos/AtrativosLang';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { isTouristAppHost } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';

/**
 * 404 de qualquer endereço fora das rotas do site e de QR com código em
 * formato inválido (`/fila/<token>`, `/conta/<token>`). Não diz se o código
 * existiu: só oferece caminhos que funcionam.
 */
export default function NaoEncontrada() {
  const t = SITE_I18N[currentAtrativosLang()].notFound;
  // No app do turista o escopo é só /atrativos (v1 TWA, #268).
  const inTouristApp = isTouristAppHost(headers().get('host'), process.env.TWA_PUBLIC_HOST);
  const others = inTouristApp
    ? []
    : [
        { href: '/fila', label: t.queue },
        { href: '/baixar', label: t.download },
        { href: '/', label: t.home },
      ];
  return (
    <div className="flex min-h-screen flex-col bg-jalapao-ground text-jalapao-text">
      <title>{t.metaTitle}</title>
      <main id="conteudo-principal" className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        <div className="flex">
          <AtrativosLanguageToggle />
        </div>
        <p className="mt-8 font-display text-lg font-bold text-jalapao-textMuted">404</p>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{t.title}</h1>
        <p className="mt-3 text-jalapao-textMuted">{t.body}</p>
        <Link href="/atrativos" className="btn-primary mt-6">
          {t.attractions}
        </Link>
        {others.length > 0 && (
          <ul className="mt-4 flex flex-col">
            {others.map((o) => (
              <li key={o.href}>
                <Link
                  href={o.href}
                  className="inline-flex min-h-[44px] items-center font-semibold text-jalapao-primaryDeep underline decoration-jalapao-primary/40 underline-offset-2"
                >
                  {o.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-6 text-sm text-jalapao-textMuted">{t.qr}</p>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </div>
  );
}

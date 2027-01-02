import type { Metadata } from 'next';
import Link from 'next/link';
import { AtrativosLanguageToggle } from '@/components/atrativos/AtrativosLang';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { Rich } from '@/components/Rich';
import { fetchApkRelease } from '@/lib/apk-release';
import { atrativosLocale, interpolate } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { BAIXAR_I18N } from '@/lib/baixar-i18n';
import { apkDownloadUrl } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';

export function generateMetadata(): Metadata {
  const t = BAIXAR_I18N[currentAtrativosLang()];
  return { title: t.metaTitle, description: t.metaDescription };
}

// O link do APK vem do ambiente (APP_APK_URL), lido a cada pedido.
export const dynamic = 'force-dynamic';

const CARD = 'rounded-2xl border border-jalapao-border bg-jalapao-surface p-5';

export default async function BaixarPage() {
  const lang = currentAtrativosLang();
  const t = BAIXAR_I18N[lang];
  const apk = apkDownloadUrl(process.env.APP_APK_URL);
  const release = await fetchApkRelease(apk);
  const version = release?.version ?? (process.env.APP_APK_VERSION?.trim() || null);
  const locale = atrativosLocale(lang);
  const facts = release && [
    version && interpolate(t.version, { version }),
    release.publishedAt &&
      interpolate(t.published, {
        date: release.publishedAt.toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'America/Sao_Paulo' }),
      }),
    `${(release.sizeBytes / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`,
  ].filter(Boolean);

  return (
    <>
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground text-jalapao-text">
        <div className="mx-auto max-w-3xl px-4 pb-14 pt-10 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/" className="text-sm font-semibold text-jalapao-primaryDeep hover:underline">
              {SITE_I18N[lang].common.backHome}
            </Link>
            <AtrativosLanguageToggle />
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">{t.title}</h1>
          <p className="mt-2 text-jalapao-textMuted">{t.lead}</p>

          <section aria-labelledby="download" className={`mt-6 ${CARD}`}>
            <h2 id="download" className="font-display text-xl font-bold">{t.download}</h2>
            {apk ? (
              <>
                <a
                  href={release?.downloadUrl ?? apk}
                  className="mt-3 inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
                >
                  {t.downloadCta}
                </a>
                {facts ? (
                  <p data-testid="apk-versao" className="mt-2 text-sm text-jalapao-textMuted">
                    {facts.join(' · ')}
                  </p>
                ) : (
                  version && <p className="mt-2 text-sm text-jalapao-textMuted">{interpolate(t.version, { version })}</p>
                )}
                {release?.sha256 && (
                  <details className="mt-3 text-sm text-jalapao-textMuted">
                    <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold text-jalapao-primaryDeep underline">
                      {t.checkTitle}
                    </summary>
                    <p>{t.checkBody}</p>
                    <p className="mt-2">SHA-256</p>
                    <code data-testid="apk-sha256" className="block break-all rounded bg-jalapao-ground px-2 py-1 text-jalapao-text">
                      {release.sha256}
                    </code>
                    <p className="mt-2">
                      <Rich text={t.checkHow} />
                    </p>
                  </details>
                )}
                {release && (
                  <a
                    href={release.notesUrl}
                    className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-jalapao-primaryDeep underline"
                  >
                    {t.notes}
                  </a>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm">{t.noApk}</p>
            )}
          </section>

          <section aria-labelledby="roteiro-instalacao" className="mt-6 space-y-3">
            <div>
              <h2 id="roteiro-instalacao" className="font-display text-2xl font-bold">{t.guideTitle}</h2>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                <Rich text={t.guideLead} />
              </p>
            </div>

            <ol className="space-y-3">
              <li className={CARD}>
                <h3 className="font-display text-lg font-bold">{t.step1}</h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-jalapao-textMuted">
                  {t.step1Items.map((item) => (
                    <li key={item}>
                      <Rich text={item} />
                    </li>
                  ))}
                </ul>
              </li>

              <li className={CARD}>
                <h3 className="font-display text-lg font-bold">{t.step2}</h3>
                <div className="mt-2 space-y-3 text-sm text-jalapao-textMuted">
                  {[
                    [t.mdmTitle, t.mdmBody],
                    [t.usbTitle, t.usbBody],
                  ].map(([title, body]) => (
                    <div key={title}>
                      <p className="font-semibold text-jalapao-text">{title}</p>
                      <p className="mt-0.5">
                        <Rich text={body} />
                      </p>
                    </div>
                  ))}
                </div>
              </li>

              <li className="rounded-2xl border border-jalapao-warn/30 bg-jalapao-warnBg p-5">
                <h3 className="font-display text-lg font-bold text-jalapao-warn">{t.step3}</h3>
                <p className="mt-1 text-sm text-jalapao-text">
                  <Rich text={t.step3Body} />
                </p>
              </li>

              <li className={CARD}>
                <h3 className="font-display text-lg font-bold">{t.step4}</h3>
                <p className="mt-1 text-sm text-jalapao-textMuted">
                  <Rich text={t.step4Body} />
                </p>
              </li>
            </ol>
          </section>

          <section aria-labelledby="uso-diario" className="mt-8 space-y-3">
            <h2 id="uso-diario" className="font-display text-2xl font-bold">{t.dailyTitle}</h2>
            <ol className="space-y-3">
              {t.daily.map((s, i) => (
                <li key={s.title} className={CARD}>
                  <h3 className="font-display text-lg font-bold">
                    {i + 1}. {s.title}
                  </h3>
                  <p className="mt-1 text-sm text-jalapao-textMuted">{s.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <p className="mt-6 text-sm text-jalapao-textMuted">{t.oneTablet}</p>
        </div>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </>
  );
}

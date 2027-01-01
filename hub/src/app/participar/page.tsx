import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { TrioPesquisadores } from '@/components/TrioPesquisadores';
import { AtrativosLanguageToggle } from '@/components/atrativos/AtrativosLang';
import { Rich } from '@/components/Rich';
import { OG_LOCALE, interpolate } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { PARTICIPAR_I18N } from '@/lib/participar-i18n';
import { SITE_I18N } from '@/lib/site-i18n';

export function generateMetadata(): Metadata {
  const lang = currentAtrativosLang();
  const t = PARTICIPAR_I18N[lang];
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    openGraph: {
      title: t.metaTitle,
      description: t.ogDescription,
      locale: OG_LOCALE[lang],
      type: 'website',
      images: [{ url: '/captacao/09_fervedouro_og.jpg', width: 1200, height: 630, alt: t.ogAlt }],
    },
  };
}

/**
 * Página pública de captação para o piloto de 2027 (HUB-CAPT-01).
 * Sem formulário, sem cookie novo e sem chamada ao PocketBase.
 */
export default function ParticiparPage() {
  const lang = currentAtrativosLang();
  const t = PARTICIPAR_I18N[lang];
  return (
    <>
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground text-jalapao-text">
        {/* 1. Abertura */}
        <section
          id="abertura"
          aria-labelledby="abertura-titulo"
          className="bg-gradient-to-b from-jalapao-terra to-jalapao-ground"
        >
          <div className="mx-auto max-w-5xl px-4 pb-10 pt-10 sm:px-6 sm:pt-14">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-jalapao-primaryDeep hover:underline"
              >
                {SITE_I18N[lang].common.backHome}
              </Link>
              <AtrativosLanguageToggle />
              <span className="w-full text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                {t.eyebrow}
              </span>
            </div>

            <div className="mt-4 grid items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <h1
                  id="abertura-titulo"
                  className="font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl"
                >
                  {t.heroTitle}
                </h1>
                <p className="mt-4 text-base leading-relaxed text-jalapao-textMuted sm:text-lg">
                  {t.heroBody}
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href="#participar"
                    className="inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
                  >
                    {t.ctaJoin}
                  </a>
                  <a
                    href="#veja-funcionando"
                    className="inline-flex min-h-[48px] items-center rounded-full border border-jalapao-border bg-jalapao-surface px-5 text-sm font-semibold text-jalapao-text hover:border-jalapao-borderStrong"
                  >
                    {t.ctaHow}
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <figure className="overflow-hidden rounded-2xl border border-jalapao-border bg-jalapao-surface p-2 shadow-sm">
                  <Image
                    src="/captacao/09_fervedouro_tablet.webp"
                    alt={t.heroAlt}
                    width={1280}
                    height={800}
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="h-auto w-full rounded-xl"
                  />
                  <figcaption className="px-2 pb-1 pt-2 text-xs text-jalapao-textMuted">
                    {t.heroCaption}
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-5xl space-y-14 px-4 pb-16 pt-4 sm:px-6">
          {/* 2. O problema no dia a dia */}
          <section id="problema" aria-labelledby="problema-titulo">
            <h2 id="problema-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              {t.problemTitle}
            </h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2">
              {t.problems.map((card) => (
                <li
                  key={card.title}
                  className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm"
                >
                  <h3 className="font-display text-lg font-bold text-jalapao-text">{card.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">{card.body}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* 3. Veja funcionando */}
          <section id="veja-funcionando" aria-labelledby="videos-titulo" className="space-y-8">
            <div>
              <h2 id="videos-titulo" className="font-display text-2xl font-bold sm:text-3xl">
                {t.videosTitle}
              </h2>
              <p className="mt-2 text-sm text-jalapao-textMuted">
                {t.videosNote}
              </p>
            </div>

            {/* Vídeo 1: o fervedouro */}
            <article
              aria-labelledby="video-fervedouro-titulo"
              className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm sm:p-6"
            >
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <div className="overflow-hidden rounded-xl border border-jalapao-border bg-black">
                    <video
                      controls
                      preload="none"
                      playsInline
                      poster="/captacao/poster_fervedouro.jpg"
                      aria-label={t.video1Aria}
                      aria-describedby="video-fervedouro-descricao"
                      className="block aspect-[16/10] w-full"
                    >
                      <source src="/captacao/cenario_01_fervedouro.mp4" type="video/mp4" />
                      {t.videoFallback}
                    </video>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                    {t.video1Eyebrow}
                  </p>
                  <h3 id="video-fervedouro-titulo" className="mt-1 font-display text-xl font-bold">
                    {t.video1Title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-jalapao-textMuted">
                    {t.video1Body}
                  </p>
                  <details id="video-fervedouro-descricao" className="mt-3 text-sm text-jalapao-textMuted">
                    <summary className="min-h-[44px] cursor-pointer font-semibold text-jalapao-primaryDeep">
                      {t.video1Summary}
                    </summary>
                    <p className="mt-2 leading-relaxed">
                      {t.video1Description}
                    </p>
                    <p className="mt-2">
                      <a href="/captacao/cenario_01_fervedouro.mp4" className="font-semibold text-jalapao-primaryDeep underline">
                        {t.video1File}
                      </a>{' '}
                      {t.videoFileNote}
                    </p>
                  </details>
                  <div className="mt-4">
                    <h4 className="text-sm font-bold text-jalapao-text">{t.notice}</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-jalapao-textMuted">
                      {t.video1Items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-6 border-t border-jalapao-border pt-5">
                <div className="grid gap-4 sm:grid-cols-12 sm:items-end">
                  <figure className="sm:col-span-5">
                    <Image
                      src="/captacao/09_fervedouro_tablet.webp"
                      alt={t.shotQueueAlt}
                      width={1280}
                      height={800}
                      sizes="(max-width: 640px) 100vw, 40vw"
                      className="h-auto w-full rounded-xl border border-jalapao-border"
                    />
                    <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                      {t.shotQueue}
                    </figcaption>
                  </figure>
                  <figure className="sm:col-span-2">
                    <Image
                      src="/captacao/10_guia_celular.webp"
                      alt={t.shotGuideAlt}
                      width={640}
                      height={1422}
                      sizes="(max-width: 640px) 50vw, 18vw"
                      className="mx-auto h-auto max-h-60 w-auto rounded-xl border border-jalapao-border"
                    />
                    <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                      <Rich text={t.shotGuide} />
                    </figcaption>
                  </figure>
                  <figure className="sm:col-span-5">
                    <Image
                      src="/captacao/11_telao_recortado.webp"
                      alt={t.shotTvAlt}
                      width={1280}
                      height={612}
                      sizes="(max-width: 640px) 100vw, 42vw"
                      className="h-auto w-full rounded-xl border border-jalapao-border"
                    />
                    <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                      <Rich text={t.shotTv} />
                    </figcaption>
                  </figure>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-jalapao-textMuted">
                  {t.sameRecord}
                </p>
              </div>
            </article>

            {/* Vídeo 2: o restaurante */}
            <article
              aria-labelledby="video-restaurante-titulo"
              className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm sm:p-6"
            >
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <div className="overflow-hidden rounded-xl border border-jalapao-border bg-black">
                    <video
                      controls
                      preload="none"
                      playsInline
                      poster="/captacao/poster_restaurante.jpg"
                      aria-label={t.video2Aria}
                      aria-describedby="video-restaurante-descricao"
                      className="block aspect-[16/10] w-full"
                    >
                      <source src="/captacao/cenario_02_restaurante.mp4" type="video/mp4" />
                      {t.videoFallback}
                    </video>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                    {t.video2Eyebrow}
                  </p>
                  <h3 id="video-restaurante-titulo" className="mt-1 font-display text-xl font-bold">
                    {t.video2Title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-jalapao-textMuted">
                    {t.video2Body}
                  </p>
                  <details id="video-restaurante-descricao" className="mt-3 text-sm text-jalapao-textMuted">
                    <summary className="min-h-[44px] cursor-pointer font-semibold text-jalapao-primaryDeep">
                      {t.video2Summary}
                    </summary>
                    <p className="mt-2 leading-relaxed">
                      {t.video2Description}
                    </p>
                    <p className="mt-2">
                      <a href="/captacao/cenario_02_restaurante.mp4" className="font-semibold text-jalapao-primaryDeep underline">
                        {t.video2File}
                      </a>{' '}
                      {t.videoFileNote}
                    </p>
                  </details>
                  <div className="mt-4">
                    <h4 className="text-sm font-bold text-jalapao-text">{t.notice}</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-jalapao-textMuted">
                      {t.video2Items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-4 border-t border-jalapao-border pt-5 sm:grid-cols-2">
                <figure>
                  <Image
                    src="/captacao/13_restaurante_reserva.webp"
                    alt={t.shotBookingAlt}
                    width={1280}
                    height={800}
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                  <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                    {t.shotBooking}
                  </figcaption>
                </figure>
                <figure>
                  <Image
                    src="/captacao/14_restaurante_nolocal.webp"
                    alt={t.shotOnSiteAlt}
                    width={1280}
                    height={800}
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                  <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                    {t.shotOnSite}
                  </figcaption>
                </figure>
              </div>
            </article>
          </section>

          {/* 4. O que cada um ganha */}
          <section id="ganhos" aria-labelledby="ganhos-titulo">
            <h2 id="ganhos-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              {t.gainsTitle}
            </h2>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">{t.gainSprings}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  {t.gainSpringsBody}
                </p>
                <div className="mt-4 pt-1">
                  <Image
                    src="/captacao/09_fervedouro_tablet.webp"
                    alt={t.gainSpringsAlt}
                    width={1280}
                    height={800}
                    sizes="(max-width: 768px) 100vw, 45vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">{t.gainHospitality}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  {t.gainHospitalityBody}
                </p>
                <div className="mt-4 pt-1">
                  <Image
                    src="/captacao/14_restaurante_nolocal.webp"
                    alt={t.gainHospitalityAlt}
                    width={1280}
                    height={800}
                    sizes="(max-width: 768px) 100vw, 45vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">{t.gainGuides}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  {t.gainGuidesBody}
                </p>
                <div className="mt-4 flex justify-center pt-1">
                  <Image
                    src="/captacao/10_guia_celular.webp"
                    alt={t.gainGuidesAlt}
                    width={640}
                    height={1422}
                    sizes="(max-width: 768px) 60vw, 240px"
                    className="h-auto max-h-72 w-auto rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">{t.gainVisitors}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  {t.gainVisitorsBody}
                </p>
                <div className="mt-4 flex justify-center pt-1">
                  <Image
                    src="/captacao/07_atrativos_celular.webp"
                    alt={t.gainVisitorsAlt}
                    width={640}
                    height={1422}
                    sizes="(max-width: 768px) 60vw, 240px"
                    className="h-auto max-h-72 w-auto rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm md:col-span-2">
                <h3 className="font-display text-lg font-bold">{t.gainPublic}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  {t.gainPublicBody}
                </p>
                <div className="mt-4 pt-1">
                  <Image
                    src="/captacao/16_painel_tablets_recortado.webp"
                    alt={t.gainPublicAlt}
                    width={1280}
                    height={473}
                    sizes="(max-width: 1024px) 100vw, 900px"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>
            </div>
          </section>

          {/* 5. Privacidade e respeito às comunidades */}
          <section
            id="privacidade"
            aria-labelledby="privacidade-titulo"
            className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 shadow-sm sm:p-8"
          >
            <h2 id="privacidade-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              {t.privacyTitle}
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {t.privacyItems.map((item) => (
                <li
                  key={item}
                  className="rounded-xl bg-jalapao-ground p-4 text-sm text-jalapao-textMuted [&_strong]:text-jalapao-text"
                >
                  <Rich text={item} />
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-jalapao-textMuted">
              <Rich text={t.privacyLinks} />
            </p>
          </section>

          {/* 6. Como funciona o piloto de 2027 */}
          <section id="piloto" aria-labelledby="piloto-titulo" className="space-y-5">
            <div>
              <h2 id="piloto-titulo" className="font-display text-2xl font-bold sm:text-3xl">
                {t.pilotTitle}
              </h2>
            </div>

            <ol className="grid gap-4 sm:grid-cols-2">
              {t.steps.map((step, index) => (
                <li
                  key={step.title}
                  className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm"
                >
                  <span className="text-xs font-bold uppercase tracking-wide text-jalapao-primaryDeep">
                    {interpolate(t.step, { number: index + 1 })}
                  </span>
                  <h3 className="mt-1 font-display text-lg font-bold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">{step.body}</p>
                </li>
              ))}
            </ol>

            <div className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 text-sm leading-relaxed text-jalapao-textMuted [&_strong]:text-jalapao-text">
              <Rich text={t.pilotFirst} />
            </div>

            <div className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 text-sm leading-relaxed text-jalapao-textMuted [&_strong]:text-jalapao-text">
              <Rich text={t.pilotTerms} />
            </div>
          </section>

          {/* 7. Trio de pesquisadores (referência NERUDS, Lattes conferido) */}
          <TrioPesquisadores lang={lang} />

          {/* 8. Chamada final */}
          <section
            id="participar"
            aria-labelledby="chamada-final-titulo"
            className="rounded-2xl border border-jalapao-primary/30 bg-gradient-to-br from-jalapao-terra to-jalapao-surface p-6 shadow-sm sm:p-8"
          >
            <h2 id="chamada-final-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              {t.finalTitle}
            </h2>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-jalapao-textMuted">
              {t.finalBody}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href="/cadastro-atrativo"
                className="inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
              >
                {t.ctaRegister}
              </Link>
              <a
                href={`https://wa.me/5563920038724?text=${encodeURIComponent(t.whatsappText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
              >
                {t.ctaWhatsapp}
              </a>
              <a
                href={`mailto:adm@triovia.org?subject=${encodeURIComponent(t.emailSubject)}`}
                className="inline-flex min-h-[48px] items-center rounded-full border border-jalapao-borderStrong bg-jalapao-surface px-5 text-sm font-semibold text-jalapao-primaryDeep hover:underline"
              >
                {t.ctaEmail}
              </a>
              <Link
                href="/atrativos"
                className="inline-flex min-h-[48px] items-center rounded-full border border-jalapao-border bg-jalapao-surface px-5 text-sm font-semibold text-jalapao-text hover:border-jalapao-borderStrong"
              >
                {t.ctaAttractions}
              </Link>
            </div>
            <p className="mt-4 text-xs text-jalapao-textMuted [&_strong]:text-jalapao-text">
              <Rich text={t.contact} />
            </p>
          </section>
        </div>
      </main>
      <InstitutionalFooter variant="compact" />
    </>
  );
}

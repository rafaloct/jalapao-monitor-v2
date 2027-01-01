import type { Metadata } from 'next';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { ContinueAs, ProfileLink } from '@/components/portal/ProfileMemory';
import { LuzNoPortal } from '@/components/portal/LuzNoPortal';
import { PORTAL_PROFILES } from '@/lib/portal';

export const metadata: Metadata = {
  title: 'Jalapão Monitor — situação dos atrativos, fila e app de campo',
  description:
    'Dunas, fervedouros, cachoeiras e serras do Jalapão (TO): veja a situação dos atrativos e planeje a visita. Também para guias, atrativos, coordenação e telão.',
};

const TURISTA = PORTAL_PROFILES.find((p) => p.id === 'turista')!;
const OUTROS_PERFIS = PORTAL_PROFILES.filter((p) => p.id !== 'turista');

/**
 * Portal por perfil (docs/product/ATORES-E-JORNADAS.md). Página estática:
 * não depende do PocketBase, abre rápido mesmo com sinal fraco. A capa é do
 * viajante (foto local, sem servidor); os outros perfis vêm logo abaixo.
 */
export default function PortalPage() {
  return (
    <>
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground text-jalapao-text">
        <section aria-labelledby="capa-titulo" className="relative isolate overflow-hidden bg-jalapao-text">
          <picture>
            <source media="(min-width: 640px)" srcSet="/capa/dunas-paisagem.webp" width={1600} height={800} />
            {/* eslint-disable-next-line @next/next/no-img-element -- recortes estáticos já otimizados, um por orientação */}
            <img
              src="/capa/dunas-retrato.webp"
              alt="Dunas alaranjadas do Jalapão no fim da tarde, com a serra ao fundo"
              width={720}
              height={900}
              fetchPriority="high"
              className="absolute inset-0 -z-20 h-full w-full object-cover"
            />
          </picture>
          {/* Contraste do texto garantido sobre qualquer parte da foto. */}
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,#141E22_0%,#141E22D9_45%,#141E22B3_68%,#141E2200_88%)] sm:bg-[linear-gradient(to_left,#141E22E6_0%,#141E22CC_45%,#141E2200_68%)]"
          />
          <div className="mx-auto flex min-h-[600px] max-w-5xl flex-col justify-end px-4 pb-5 pt-44 sm:min-h-[500px] sm:justify-center sm:px-6 sm:pb-8 sm:pt-16">
            {/* No desktop o texto fica sobre a mata escura e a duna aparece inteira. */}
            <div className="sm:ml-auto sm:w-[27rem]">
              <p className="text-sm font-semibold text-white">Território do Jalapão, Tocantins</p>
              <h1
                id="capa-titulo"
                className="mt-2 max-w-xl font-display text-4xl font-bold leading-[1.05] text-white sm:text-5xl"
              >
                O Jalapão muda de cor com o sol
              </h1>
              <p className="mt-3 max-w-md text-base text-white sm:text-lg">
                Dunas, fervedouros, cachoeiras e serras. Veja cada lugar na sua luz e a situação antes de sair.
              </p>
              <div className="mt-3">
                <LuzNoPortal />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
                <ProfileLink
                  profileId={TURISTA.id}
                  href={TURISTA.primary.href}
                  className="inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
                >
                  {TURISTA.primary.label}
                </ProfileLink>
                {TURISTA.secondary.map((s) => (
                  <ProfileLink
                    key={s.href}
                    profileId={TURISTA.id}
                    href={s.href}
                    className="inline-flex min-h-[44px] items-center text-sm font-semibold text-white underline decoration-white/60 underline-offset-4 hover:decoration-white"
                  >
                    {s.label}
                  </ProfileLink>
                ))}
              </div>
              <p className="mt-4 text-xs text-white/90">
                Foto:{' '}
                <a
                  href="https://commons.wikimedia.org/wiki/File:Duna_do_Jalap%C3%A3o.jpg"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  Rubens de Camargo Vianna Filho
                </a>
                , CC BY-SA 4.0, recortada
              </p>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-5xl px-4 pb-14 sm:px-6">
          <ContinueAs />
          <h2 className="mt-8 font-display text-2xl font-bold">Trabalha com turismo ou cuida do território?</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {OUTROS_PERFIS.map((p) => (
              <li
                key={p.id}
                className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm"
              >
                <h3 className="font-display text-xl font-bold">{p.title}</h3>
                <p className="mt-1 flex-1 text-sm text-jalapao-textMuted">{p.lead}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <ProfileLink
                    profileId={p.id}
                    href={p.primary.href}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-jalapao-primaryDeep px-5 font-semibold text-jalapao-primaryDeep hover:bg-jalapao-terra"
                  >
                    {p.primary.label}
                  </ProfileLink>
                  {p.secondary.map((s) => (
                    <ProfileLink
                      key={s.href}
                      profileId={p.id}
                      href={s.href}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-jalapao-border px-4 text-sm font-semibold hover:border-jalapao-borderStrong"
                    >
                      {s.label}
                    </ProfileLink>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-sm text-jalapao-textMuted">
            Nenhuma página pública mostra nome ou telefone de visitantes. Dados de pagamento só com login.
          </p>
        </div>
      </main>
      <InstitutionalFooter variant="compact" />
    </>
  );
}

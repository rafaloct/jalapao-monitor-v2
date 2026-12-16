import type { Metadata } from 'next';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { ContinueAs, ProfileLink } from '@/components/portal/ProfileMemory';
import { PORTAL_PROFILES } from '@/lib/portal';

export const metadata: Metadata = {
  title: 'Jalapão Monitor — situação dos atrativos, fila e app de campo',
  description:
    'Escolha como você usa o Jalapão Monitor: turista, guia ou agência, quem trabalha num atrativo, coordenação ou telão.',
};

/**
 * Portal por perfil (docs/product/ATORES-E-JORNADAS.md). Página estática:
 * não depende do PocketBase, abre rápido mesmo com sinal fraco.
 */
export default function PortalPage() {
  return (
    <>
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground text-jalapao-text">
        <section className="bg-gradient-to-b from-jalapao-terra to-jalapao-ground">
          <div className="mx-auto max-w-5xl px-4 pb-6 pt-10 sm:px-6 sm:pt-14">
            <p className="text-sm font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
              Território do Jalapão · Tocantins
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold leading-tight sm:text-5xl">
              Como você vai usar o Jalapão Monitor?
            </h1>
            <p className="mt-3 max-w-2xl text-base text-jalapao-textMuted sm:text-lg">
              Situação dos atrativos ao vivo, fila do fervedouro, app dos postos de campo e painel da
              coordenação. Escolha o seu caminho.
            </p>
            <ContinueAs />
          </div>
        </section>

        <div className="mx-auto max-w-5xl px-4 pb-14 sm:px-6">
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {PORTAL_PROFILES.map((p) => (
              <li
                key={p.id}
                className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm sm:[&:last-child:nth-child(odd)]:col-span-2"
              >
                <h2 className="font-display text-xl font-bold">{p.title}</h2>
                <p className="mt-1 flex-1 text-sm text-jalapao-textMuted">{p.lead}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <ProfileLink
                    profileId={p.id}
                    href={p.primary.href}
                    className="inline-flex min-h-[44px] items-center rounded-full bg-jalapao-primaryDeep px-5 font-semibold text-white hover:underline"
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

import type { Metadata, Viewport } from 'next';
import Link from 'next/link';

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
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#9C4A1E',
};

export default function AtrativosLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col bg-jalapao-ground text-jalapao-text">
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <header className="border-b border-jalapao-border bg-jalapao-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/atrativos"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg font-display text-lg font-bold text-jalapao-primaryDeep"
          >
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-jalapao-primary" />
            Atrativos do Jalapão
          </Link>
          <Link
            href="/fila"
            className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-sm font-semibold text-jalapao-primaryDeep underline decoration-jalapao-primary/40 underline-offset-2"
          >
            Já está na fila? Ver sua posição
          </Link>
        </div>
      </header>
      <main id="conteudo" className="flex-1">
        {children}
      </main>
      <footer className="border-t border-jalapao-border bg-jalapao-surface">
        <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-sm text-jalapao-textMuted sm:px-6">
          <p>
            Jalapão Monitor — pesquisa de extensão UFT / FAPT / SEPLAN para o monitoramento do fluxo
            turístico e o Plano de Manejo do território.
          </p>
          <p>
            A situação de cada local vem dos registros dos monitores de campo e é uma estimativa
            operacional. Horários em horário de Brasília. Fotos: créditos indicados em cada página.
          </p>
        </div>
      </footer>
    </div>
  );
}

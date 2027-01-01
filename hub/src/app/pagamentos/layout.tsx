import type { Metadata } from 'next';
import { AtrativosLangProvider } from '@/components/atrativos/AtrativosLang';

export const metadata: Metadata = {
  title: 'Pagamentos — Jalapão Monitor',
  description: 'Cobranças e repasses dos atrativos. Exige login.',
  robots: { index: false },
};

/** Área de trabalho só em português: não segue o idioma escolhido no site público. */
export default function AreaInternaLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div lang="pt-BR">
      <AtrativosLangProvider lang="pt" fixed>
        {children}
      </AtrativosLangProvider>
    </div>
  );
}

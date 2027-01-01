import type { Metadata } from 'next';
import { AtrativosLangProvider } from '@/components/atrativos/AtrativosLang';

export const metadata: Metadata = {
  title: 'Jalapão Monitor — Painel Operacional do Território',
  description:
    'Monitoramento de capacidade de carga, filas em fervedouros e pressão diária de visitação no Território do Jalapão (BRT).',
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

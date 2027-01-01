import type { Metadata, Viewport } from 'next';

import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { FILA_I18N } from '@/lib/fila-i18n';

export function generateMetadata(): Metadata {
  const t = FILA_I18N[currentAtrativosLang()];
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#9C4A1E',
};

export default function FilaLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}

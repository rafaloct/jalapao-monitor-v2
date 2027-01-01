import type { Metadata } from 'next';

import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { SITE_I18N } from '@/lib/site-i18n';

export function generateMetadata(): Metadata {
  const t = SITE_I18N[currentAtrativosLang()].signup;
  return { title: t.metaTitle, description: t.metaDescription };
}

export default function CadastroLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}

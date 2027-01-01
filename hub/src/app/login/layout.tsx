import type { Metadata } from 'next';

import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { SITE_I18N } from '@/lib/site-i18n';

export function generateMetadata(): Metadata {
  const t = SITE_I18N[currentAtrativosLang()].login;
  return { title: t.metaTitle, description: t.metaDescription, robots: { index: false } };
}

export default function LoginLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}

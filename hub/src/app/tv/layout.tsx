import type { Metadata, Viewport } from 'next';

import { OG_LOCALE } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { TV_I18N } from '@/lib/tv-i18n';

export function generateMetadata(): Metadata {
  const lang = currentAtrativosLang();
  const t = TV_I18N[lang];
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    openGraph: { title: t.metaTitle, description: t.ogDescription, locale: OG_LOCALE[lang], type: 'website' },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0D0B0A',
};

export default function TvLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen bg-[#0D0B0A] text-[#FAF6F3] selection:bg-[#E8925C]/30 selection:text-[#FAF6F3]">
      {children}
    </div>
  );
}

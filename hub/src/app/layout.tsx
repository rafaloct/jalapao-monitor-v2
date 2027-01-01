import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AtrativosLangProvider } from "@/components/atrativos/AtrativosLang";
import { OG_LOCALE, atrativosLocale } from "@/lib/atrativos-i18n";
import { currentAtrativosLang } from "@/lib/atrativos-lang-server";
import { SITE_I18N } from "@/lib/site-i18n";

// Fontes servidas do próprio pacote (OFL 1.1), não baixadas do Google no
// build: o download falhava de vez em quando e derrubava o CI.
const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-sans",
});

const outfit = localFont({
  src: "../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-display",
});

export function generateMetadata(): Metadata {
  const lang = currentAtrativosLang();
  const t = SITE_I18N[lang].portal;
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    openGraph: {
      title: t.metaTitle,
      description: t.metaDescription,
      locale: OG_LOCALE[lang],
      type: "website",
      images: ["/og-image.png"],
    },
    manifest: "/site.webmanifest",
    icons: {
      icon: [
        { url: "/favicon.ico" },
        { url: "/favicon.svg", type: "image/svg+xml" },
        { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
        { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      ],
      apple: "/apple-touch-icon.png",
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#9C4A1E",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const lang = currentAtrativosLang();
  return (
    <html
      lang={atrativosLocale(lang)}
      data-type="software"
      className={`${inter.variable} ${outfit.variable}`}
    >
      <body className="font-sans bg-jalapao-ground text-jalapao-text antialiased">
        <AtrativosLangProvider lang={lang}>{children}</AtrativosLangProvider>
      </body>
    </html>
  );
}

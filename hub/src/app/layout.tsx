import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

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

export const metadata: Metadata = {
  title: "Jalapão Monitor — Painel Operacional do Território",
  description:
    "Monitoramento de capacidade de carga, filas em fervedouros e pressão diária de visitação no Território do Jalapão (BRT).",
  openGraph: {
    title: "Jalapão Monitor — Painel Operacional do Território",
    description:
      "Ocupação em tempo real, fluxo fila-água em fervedouros e indicadores ambientais de visitação no Jalapão.",
    locale: "pt_BR",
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
  return (
    <html
      lang="pt-BR"
      data-type="software"
      className={`${inter.variable} ${outfit.variable}`}
    >
      <body className="font-sans bg-jalapao-ground text-jalapao-text antialiased">
        {children}
      </body>
    </html>
  );
}

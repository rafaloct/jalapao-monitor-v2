import type { Metadata, Viewport } from "next";
import { Inter, Outfit } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-sans",
});

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["600", "700"],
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

import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Jalapão Monitor — Painel TV Kiosk',
  description:
    'Painel de telão em tempo real para bilheteria territorial e controle de capacidade no atrativo (horário oficial BRT).',
  openGraph: {
    title: 'Jalapão Monitor — Painel TV Kiosk',
    description:
      'Lotação atual, fila, fluxo da última hora e alertas operacionais em modo telão para o Território do Jalapão.',
    locale: 'pt_BR',
    type: 'website',
  },
};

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

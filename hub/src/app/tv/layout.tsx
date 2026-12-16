import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Telão dos atrativos — Jalapão Monitor',
  description:
    'Situação dos atrativos do Jalapão ao vivo, para o telão da recepção ou da bilheteria (horário de Brasília).',
  openGraph: {
    title: 'Telão dos atrativos — Jalapão Monitor',
    description:
      'Quem está no local, a fila e os avisos do dia, num telão para o Território do Jalapão.',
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

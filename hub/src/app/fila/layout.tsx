import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Jalapão Monitor — Sua posição na fila',
  description:
    'Acompanhe a posição do seu grupo na fila do atrativo e a estimativa de espera em tempo real (horário BRT).',
  robots: { index: false, follow: false },
};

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

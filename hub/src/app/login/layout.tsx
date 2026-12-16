import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Entrar no painel — Jalapão Monitor',
  description: 'Acesso da gestão dos atrativos e da coordenação ao painel do Jalapão Monitor.',
  robots: { index: false },
};

export default function LoginLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}

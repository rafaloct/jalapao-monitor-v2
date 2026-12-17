import { notFound } from 'next/navigation';
import ContaClient from '@/components/conta/ContaClient';
import { isValidAccountToken } from '@/lib/conta';

/**
 * Página pública `/conta/<account_token>` — QR do check-in (FOL-01
 * inc. 5, folio.md §9). Shell mínimo; a conta chega via `/api/conta`
 * (projeção sanitizada). Token fora do formato nem chama a API.
 * `noindex`: link pessoal nunca entra em buscador.
 */
export const metadata = {
  title: 'Sua conta · Atrativos do Jalapão',
  robots: { index: false, follow: false },
};

export default function ContaTokenPage({ params }: { params: { token: string } }) {
  const token = decodeURIComponent(params.token ?? '').trim();
  if (!isValidAccountToken(token)) notFound();
  return <ContaClient token={token} />;
}

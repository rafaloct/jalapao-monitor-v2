import { notFound } from 'next/navigation';
import ContaClient from '@/components/conta/ContaClient';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { isValidAccountToken } from '@/lib/conta';
import { SITE_I18N } from '@/lib/site-i18n';

/**
 * Página pública `/conta/<account_token>` — QR do check-in (FOL-01
 * inc. 5, folio.md §9). Shell mínimo; a conta chega via `/api/conta`
 * (projeção sanitizada). Token fora do formato nem chama a API.
 * `noindex`: link pessoal nunca entra em buscador.
 */
export function generateMetadata() {
  return {
    title: SITE_I18N[currentAtrativosLang()].account.metaTitle,
    robots: { index: false, follow: false },
  };
}

export default function ContaTokenPage({ params }: { params: { token: string } }) {
  const token = decodeURIComponent(params.token ?? '').trim();
  if (!isValidAccountToken(token)) notFound();
  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex-1">
        <ContaClient token={token} />
      </div>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </div>
  );
}

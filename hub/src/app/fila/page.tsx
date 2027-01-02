import Link from 'next/link';
import FilaLookupClient from '@/components/fila/FilaLookupClient';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { cameFromGuide } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';

/** Lookup público por código `G-###` + atrativo — sem PII (QUEUE-01). */
export default function FilaLookupPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  return (
    <div className="relative">
      {/* Fora do cliente: continua à mão depois que a consulta vira acompanhamento. */}
      {cameFromGuide(searchParams.de) && (
        <Link
          href="/guia"
          className="absolute left-4 top-4 z-10 inline-flex min-h-[44px] max-w-[calc(100%-11rem)] items-center gap-1 text-sm font-semibold text-jalapao-primaryDeep underline-offset-4 hover:underline"
        >
          <span aria-hidden="true">←</span> {SITE_I18N[currentAtrativosLang()].guide.back}
        </Link>
      )}
      <FilaLookupClient />
      <InstitutionalFooter variant="compact" showTeam={false} />
    </div>
  );
}

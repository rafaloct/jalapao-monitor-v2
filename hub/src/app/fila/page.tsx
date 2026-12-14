import FilaLookupClient from '@/components/fila/FilaLookupClient';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';

/** Lookup público por código `G-###` + atrativo — sem PII (QUEUE-01). */
export default function FilaLookupPage() {
  return (
    <>
      <FilaLookupClient />
      <InstitutionalFooter variant="compact" showTeam={false} />
    </>
  );
}

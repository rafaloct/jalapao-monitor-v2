'use client';

import { useState } from 'react';

/** Denúncia anônima de uma foto publicada. */
export function ReportPhoto({ id, label, done }: { id: string; label: string; done: string }) {
  const [sent, setSent] = useState(false);
  if (sent) return <span className="text-xs text-white/90">{done}</span>;
  return (
    <button
      type="button"
      onClick={async () => {
        setSent(true);
        await fetch('/api/contribuicoes/denuncia', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        }).catch(() => undefined);
      }}
      className="text-xs font-semibold text-white underline underline-offset-2"
    >
      {label}
    </button>
  );
}

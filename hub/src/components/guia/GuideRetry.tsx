'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { SITE_I18N } from '@/lib/site-i18n';

/** Pede a página de novo ao servidor sem recarregar o navegador. */
export function GuideRetry() {
  const t = SITE_I18N[useAtrativosLang().lang].guide;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
      className="btn-primary min-h-[48px] text-base"
    >
      <RefreshCw aria-hidden="true" size={18} className={pending ? 'animate-spin' : ''} />
      {pending ? t.retrying : t.retry}
    </button>
  );
}

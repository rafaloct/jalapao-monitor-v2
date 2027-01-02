'use client';

/**
 * Link para uma página que só existe com internet. Sem sinal, seguir o link
 * tiraria o guia da cópia que funciona e cairia no erro do navegador: o aviso
 * aparece no lugar e a página fica onde está.
 */

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { useLiveSituations } from '@/components/atrativos/LiveSituation';
import { interpolate } from '@/lib/atrativos-i18n';
import { SITE_I18N } from '@/lib/site-i18n';

const PROBE_MS = 5_000;

/** O aparelho pode dizer que está conectado sem nada passar: um pedido curto tira a dúvida. */
async function reachable(href: string): Promise<boolean> {
  if (!navigator.onLine) return false;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PROBE_MS);
  try {
    return (await fetch(href, { method: 'HEAD', cache: 'no-store', signal: abort.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function OnlineLink({
  href,
  label,
  className,
  noticeClassName = '',
  children,
}: {
  href: string;
  /** Nome do link dentro do aviso. */
  label: string;
  className?: string;
  noticeClassName?: string;
  children: ReactNode;
}) {
  const t = SITE_I18N[useAtrativosLang().lang].guide;
  const failed = useLiveSituations()?.failed ?? false;
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'testing' | 'blocked'>('idle');

  useEffect(() => {
    const clear = () => setState('idle');
    window.addEventListener('online', clear);
    return () => window.removeEventListener('online', clear);
  }, []);

  return (
    <>
      <Link
        href={href}
        className={className}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || (navigator.onLine && !failed)) return;
          e.preventDefault();
          setState('testing');
          void reachable(href).then((ok) => {
            setState(ok ? 'idle' : 'blocked');
            if (ok) router.push(href);
          });
        }}
      >
        {children}
      </Link>
      <div role="status" className={state === 'idle' ? 'hidden' : noticeClassName}>
        {state === 'testing' && <p className="rounded-lg bg-jalapao-terra p-3 text-sm">{t.testingNetwork}</p>}
        {state === 'blocked' && (
          <div className="flex items-start gap-2 rounded-lg border border-jalapao-warn/40 bg-jalapao-warnBg py-1 pl-3 text-sm font-semibold text-jalapao-warn">
            <p className="flex-1 py-2">{interpolate(t.needsNetwork, { link: label })}</p>
            <button
              type="button"
              aria-label={t.dismiss}
              onClick={() => setState('idle')}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>
        )}
      </div>
    </>
  );
}

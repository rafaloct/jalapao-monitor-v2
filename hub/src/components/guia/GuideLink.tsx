'use client';

import type { ComponentProps } from 'react';
import Link from 'next/link';
import { useLiveSituations } from '@/components/atrativos/LiveSituation';

/**
 * Link para página que pode estar guardada. Sem sinal faz a navegação inteira,
 * que o service worker atende na hora com a cópia; a navegação interna ficaria
 * esperando um servidor que não responde.
 */
export function GuideLink({ href, onClick, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const failed = useLiveSituations()?.failed ?? false;
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (!failed || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        window.location.assign(href);
      }}
      {...props}
    />
  );
}

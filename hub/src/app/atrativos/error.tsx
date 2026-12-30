'use client';

/**
 * Servidor de dados fora do ar. A carga das páginas é estrita (FetchOpts):
 * melhor dizer "indisponível" do que publicar zeros ou um 404 para um
 * atrativo que existe.
 */

import Link from 'next/link';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';

export default function AtrativosError({ reset }: { error: Error; reset: () => void }) {
  const { t } = useAtrativosLang();
  return (
    <section className="mx-auto max-w-xl px-4 py-16 text-center" role="alert">
      <h1 className="font-display text-2xl font-bold text-jalapao-text">{t.error.title}</h1>
      <p className="mt-3 text-base text-jalapao-textMuted">{t.error.body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="min-h-[44px] rounded-full bg-jalapao-primaryDeep px-5 font-semibold text-white"
        >
          {t.error.retry}
        </button>
        <Link
          href="/atrativos"
          className="inline-flex min-h-[44px] items-center rounded-full border border-jalapao-border px-5 font-semibold text-jalapao-text"
        >
          {t.error.queue}
        </Link>
      </div>
    </section>
  );
}

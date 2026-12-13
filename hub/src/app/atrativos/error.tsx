'use client';

/**
 * Servidor de dados fora do ar. A carga das páginas é estrita (FetchOpts):
 * melhor dizer "indisponível" do que publicar zeros ou um 404 para um
 * atrativo que existe.
 */

import Link from 'next/link';

export default function AtrativosError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="mx-auto max-w-xl px-4 py-16 text-center" role="alert">
      <h1 className="font-display text-2xl font-bold text-jalapao-text">
        Situação temporariamente indisponível
      </h1>
      <p className="mt-3 text-base text-jalapao-textMuted">
        Não foi possível consultar os dados dos atrativos agora. Isso costuma ser passageiro: tente de novo em
        alguns minutos.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="min-h-[44px] rounded-full bg-jalapao-primaryDeep px-5 font-semibold text-white"
        >
          Tentar de novo
        </button>
        <Link
          href="/fila"
          className="inline-flex min-h-[44px] items-center rounded-full border border-jalapao-border px-5 font-semibold text-jalapao-text"
        >
          Ver posição na fila
        </Link>
      </div>
    </section>
  );
}

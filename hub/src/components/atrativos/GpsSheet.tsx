'use client';

/**
 * "Abrir no GPS do celular" (Figma M16): antes de sair do site, um aviso
 * curto — estrada de areia, sinal que falha — e então o app de mapas do
 * próprio turista. Nenhuma rota calculada por nós, nenhum turn-by-turn.
 */

import { useEffect, useRef, useState } from 'react';

interface Props {
  name: string;
  url: string;
  /** false = busca pelo nome (sem ponto exato). */
  exact: boolean;
  className?: string;
}

export function GpsSheet({ name, url, exact, className }: Props) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Abrir no GPS do celular
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        aria-labelledby="gps-titulo"
        className="m-0 mt-auto w-full max-w-none rounded-t-3xl bg-white p-0 text-jalapao-text backdrop:bg-black/45 sm:m-auto sm:max-w-md sm:rounded-3xl"
      >
        <div className="space-y-4 p-6">
          <h2 id="gps-titulo" className="font-display text-2xl font-bold">
            {name}
          </h2>
          <p className="text-base text-jalapao-textMuted">
            Você vai sair do Jalapão Monitor e abrir o app de mapas do seu celular. O trajeto é calculado
            por ele, não por nós.
          </p>
          <div className="rounded-xl bg-jalapao-warnBg p-4 text-sm text-jalapao-warn">
            <p className="font-bold">Antes de sair</p>
            <p className="mt-1">
              Muitos acessos no Jalapão são estrada de areia (4×4). O sinal de celular pode falhar: se puder,
              baixe o mapa offline no seu app. Confirme o acesso com seu condutor.
            </p>
            {!exact && <p className="mt-2">Este link busca pelo nome do lugar, não por um ponto exato.</p>}
          </div>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex min-h-[52px] items-center justify-center rounded-xl bg-jalapao-primaryDeep px-5 font-semibold text-white"
          >
            Abrir no app de mapas<span className="sr-only"> (abre fora deste site)</span>
          </a>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-jalapao-text font-semibold"
          >
            Agora não
          </button>
        </div>
      </dialog>
    </>
  );
}

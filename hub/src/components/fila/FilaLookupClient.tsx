'use client';

/**
 * Formulário de lookup `/fila` (QUEUE-01): turista sem QR digita o código
 * `G-###` do ticket + escolhe o atrativo. Após o primeiro resultado, o
 * componente troca para o `QueueStatusClient` (polling + avisos).
 */

import { useEffect, useState } from 'react';
import QueueStatusClient from '@/components/fila/QueueStatusClient';
import FilaLanguageToggle from '@/components/fila/FilaLanguageToggle';
import { useFilaLang } from '@/components/fila/useFilaLang';
import { normalizeGroupCode } from '@/lib/queue-position';
import type { FilaLocal } from '@/lib/fila-locais';

type LookupErrorKey =
  | 'lookupInvalidCode'
  | 'lookupChoosePlace'
  | 'lookupNotFound'
  | 'lookupConnectionError';

export default function FilaLookupClient() {
  const [lang, , t] = useFilaLang();
  const [places, setPlaces] = useState<FilaLocal[]>([]);
  const [placesLoaded, setPlacesLoaded] = useState(false);
  const [placesFailed, setPlacesFailed] = useState(false);
  const [placesAttempt, setPlacesAttempt] = useState(0);
  const [code, setCode] = useState('');
  const [place, setPlace] = useState('');
  const [error, setError] = useState<LookupErrorKey | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeLookup, setActiveLookup] = useState<{
    kind: 'code';
    code: string;
    place: string;
  } | null>(null);

  useEffect(() => {
    setPlacesFailed(false);
    void fetch('/api/fila/locais', { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: { places?: Array<FilaLocal | string> }) => {
        // Aceita o formato antigo (string[]) durante o deploy da rota nova.
        const list: FilaLocal[] = (d.places ?? []).map((p) =>
          typeof p === 'string' ? { name: p, hasQueueToday: true } : p,
        );
        setPlaces(list);
        setPlacesLoaded(true);
        if (list.length === 1) setPlace(list[0].name);
      })
      // Lista vazia por falha não pode virar "Escolha o atrativo".
      .catch(() => setPlacesFailed(true));
  }, [placesAttempt]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const normalized = normalizeGroupCode(code);
    if (!normalized) {
      setError('lookupInvalidCode');
      return;
    }
    if (!place) {
      setError(placesFailed ? 'lookupConnectionError' : 'lookupChoosePlace');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/fila/posicao?code=${encodeURIComponent(normalized)}&place=${encodeURIComponent(place)}`,
        { cache: 'no-store' },
      );
      if (res.status === 404) {
        setError('lookupNotFound');
        return;
      }
      if (!res.ok) throw new Error();
      setActiveLookup({ kind: 'code', code: normalized, place });
    } catch {
      setError('lookupConnectionError');
    } finally {
      setSubmitting(false);
    }
  }

  // O lookup já fica em estado no formato da prop — identidade estável quando
  // a troca de idioma re-renderiza este componente, sem reiniciar o polling.
  if (activeLookup) {
    return <QueueStatusClient lookup={activeLookup} />;
  }

  return (
    <main
      lang={lang}
      className="flex min-h-screen flex-col items-center justify-center bg-jalapao-ground px-5 pb-10 pt-20 text-jalapao-text"
    >
      <FilaLanguageToggle />
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-sm">
        <h1 className="font-display text-3xl font-bold">{t.lookupTitle}</h1>
        <p className="mt-2 text-jalapao-textMuted">{t.lookupSubtitle}</p>

        <form onSubmit={(e) => void onSubmit(e)} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="fila-code"
              className="mb-1 block text-sm font-medium"
            >
              {t.lookupCodeLabel}
            </label>
            {/*
              Teclado numérico de propósito: `normalizeGroupCode` aceita 1-3
              dígitos puros ("42" → G-042) e a única outra forma válida é
              `G-\d{3,}` — também só dígitos após um prefixo que o turista
              nunca precisa digitar. Letras jamais são exigidas, então o
              teclado numérico (alvos grandes, uma mão, sol) é estritamente
              melhor que o alfanumérico. `enterKeyHint="go"` rotula a tecla
              de envio como "Ir"/"Go" e submete o form.
            */}
            <div className="flex items-center rounded-xl border-2 border-jalapao-border focus-within:border-jalapao-primaryDeep">
              <span className="pl-4 font-display text-2xl tracking-widest text-jalapao-textMuted">
                G-
              </span>
              <input
                id="fila-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/^G-/i, ''))}
                placeholder="42"
                autoComplete="off"
                inputMode="numeric"
                enterKeyHint="go"
                className="w-full min-w-0 rounded-xl px-2 py-3 font-display text-2xl tracking-widest focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="fila-place"
              className="mb-1 block text-sm font-medium"
            >
              {t.lookupPlaceLabel}
            </label>
            {placesFailed ? (
              <div role="alert" className="rounded-xl bg-jalapao-dangerBg px-4 py-3 text-sm text-jalapao-danger">
                <p>{t.lookupPlacesError}</p>
                <button
                  type="button"
                  onClick={() => setPlacesAttempt((n) => n + 1)}
                  className="mt-2 min-h-[44px] rounded-lg border-2 border-jalapao-danger px-4 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
                >
                  {t.retry}
                </button>
              </div>
            ) : placesLoaded && places.length === 0 ? (
              <p role="status" className="rounded-xl bg-jalapao-ground px-4 py-3 text-sm text-jalapao-textMuted">
                {t.lookupNoPlaces}
              </p>
            ) : (
              <select
                id="fila-place"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                className="w-full rounded-xl border-2 border-jalapao-border bg-white px-4 py-3 text-lg focus:border-jalapao-primaryDeep focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
              >
                <option value="">{t.lookupSelectPlaceholder}</option>
                {places.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.hasQueueToday ? p.name : `${p.name} — ${t.lookupNoQueueToday}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          {error && (
            <p className="rounded-xl bg-jalapao-dangerBg px-4 py-3 text-sm text-jalapao-danger">
              {t[error]}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-jalapao-primaryDeep py-4 font-display text-xl font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep disabled:opacity-50"
          >
            {submitting ? t.lookupSubmitting : t.lookupSubmit}
          </button>
        </form>
      </div>

      <footer className="mt-8 text-center text-xs text-jalapao-textMuted">
        <p>{t.brandFooter}</p>
        <a
          href="/atrativos"
          className="mt-3 block min-h-[24px] font-semibold text-jalapao-primaryDeep underline decoration-jalapao-primary/40 underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
        >
          {t.footerAttractionsLink}
        </a>
        {/* Mesma aresta comercial da página de status — a lookup é a porta
            de entrada pública do sistema. */}
        <a
          href="/participar"
          className="mt-2 inline-block min-h-[24px] font-medium text-jalapao-primaryDeep underline decoration-jalapao-primary/40 underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
        >
          {t.footerOwnerLink}
        </a>
      </footer>
    </main>
  );
}

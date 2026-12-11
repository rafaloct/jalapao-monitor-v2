'use client';

/**
 * Formulário de lookup `/fila` (QUEUE-01): turista sem QR digita o código
 * `G-###` do ticket + escolhe o atrativo. Após o primeiro resultado, o
 * componente troca para o `QueueStatusClient` (polling + avisos).
 */

import { useEffect, useState } from 'react';
import QueueStatusClient from '@/components/fila/QueueStatusClient';
import { normalizeGroupCode } from '@/lib/queue-position';

export default function FilaLookupClient() {
  const [places, setPlaces] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [place, setPlace] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [active, setActive] = useState<{ code: string; place: string } | null>(
    null,
  );

  useEffect(() => {
    void fetch('/api/fila/locais', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { places: [] }))
      .then((d: { places?: string[] }) => {
        const list = d.places ?? [];
        setPlaces(list);
        if (list.length === 1) setPlace(list[0]);
      })
      .catch(() => setPlaces([]));
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const normalized = normalizeGroupCode(code);
    if (!normalized) {
      setError('Digite o código do ticket (ex.: G-042 ou 42).');
      return;
    }
    if (!place) {
      setError('Escolha o atrativo.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/fila/posicao?code=${encodeURIComponent(normalized)}&place=${encodeURIComponent(place)}`,
        { cache: 'no-store' },
      );
      if (res.status === 404) {
        setError('Código não encontrado para hoje neste atrativo.');
        return;
      }
      if (!res.ok) throw new Error();
      setActive({ code: normalized, place });
    } catch {
      setError('Falha de conexão — tente de novo.');
    } finally {
      setSubmitting(false);
    }
  }

  if (active) {
    return (
      <QueueStatusClient
        lookup={{ kind: 'code', code: active.code, place: active.place }}
      />
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-jalapao-ground px-5 py-10 text-jalapao-text">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-sm">
        <h1 className="font-display text-3xl font-bold">
          Sua posição na fila
        </h1>
        <p className="mt-2 text-jalapao-textMuted">
          Digite o código impresso no seu ticket de entrada.
        </p>

        <form onSubmit={(e) => void onSubmit(e)} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="fila-code"
              className="mb-1 block text-sm font-medium"
            >
              Código do grupo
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
            <input
              id="fila-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="G-042"
              autoComplete="off"
              inputMode="numeric"
              enterKeyHint="go"
              className="w-full rounded-xl border-2 border-jalapao-border px-4 py-3 font-display text-2xl tracking-widest uppercase focus:border-jalapao-primaryDeep focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="fila-place"
              className="mb-1 block text-sm font-medium"
            >
              Atrativo
            </label>
            <select
              id="fila-place"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              className="w-full rounded-xl border-2 border-jalapao-border bg-white px-4 py-3 text-lg focus:border-jalapao-primaryDeep focus:outline-none"
            >
              <option value="">Selecionar…</option>
              {places.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p className="rounded-xl bg-jalapao-dangerBg px-4 py-3 text-sm text-jalapao-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-jalapao-primaryDeep py-4 font-display text-xl font-semibold text-white disabled:opacity-50"
          >
            {submitting ? 'Buscando…' : 'Ver minha posição'}
          </button>
        </form>
      </div>

      <footer className="mt-8 text-center text-xs text-jalapao-textMuted">
        <p>Jalapão Monitor · Território do Jalapão</p>
      </footer>
    </main>
  );
}

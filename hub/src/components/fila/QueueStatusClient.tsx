'use client';

/**
 * Cartão público de posição na fila (QUEUE-01) — tipografia grande para
 * leitura à distância no sol do cerrado, polling de 20 s no Wi-Fi do
 * atrativo e aviso por Notification/Service Worker na virada de estado
 * ("faltam 2 grupos" / "entrou na água").
 *
 * Consumo: `/fila/[token]` (modo token) e `/fila` (modo código+atrativo).
 * Nunca renderiza PII de terceiros — a API já devolve somente campos
 * agregados/sanitizados (ver `lib/queue-position.ts`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueuePositionView } from '@/lib/queue-position';
import NearbyRegionBlock from './NearbyRegionBlock';

const POLL_MS = 20_000;
const SW_PATH = '/sw-queue.js';

type Lookup =
  | { kind: 'token'; token: string }
  | { kind: 'code'; code: string; place: string };

interface Props {
  lookup: Lookup;
}

function buildQuery(lookup: Lookup): string {
  if (lookup.kind === 'token') {
    return `token=${encodeURIComponent(lookup.token)}`;
  }
  return `code=${encodeURIComponent(lookup.code)}&place=${encodeURIComponent(lookup.place)}`;
}

async function fetchPosition(lookup: Lookup): Promise<QueuePositionView | null> {
  try {
    const res = await fetch(`/api/fila/posicao?${buildQuery(lookup)}`, {
      cache: 'no-store',
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`http ${res.status}`);
    return (await res.json()) as QueuePositionView;
  } catch {
    return null;
  }
}

/** Registra o SW uma vez; devolve a registration para `showNotification`. */
async function ensureSw(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register(SW_PATH);
  } catch {
    return null;
  }
}

const STATUS_LABEL: Record<string, string> = {
  queued: 'Na fila',
  visiting: 'Na água',
  exited: 'Concluído',
};

export default function QueueStatusClient({ lookup }: Props) {
  const [view, setView] = useState<QueuePositionView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [notifyOn, setNotifyOn] = useState(false);
  const swRef = useRef<ServiceWorkerRegistration | null>(null);
  const prevRef = useRef<QueuePositionView | null>(null);

  const notify = useCallback((title: string, body: string) => {
    const reg = swRef.current;
    if (!reg || Notification.permission !== 'granted') return;
    const options = {
      body,
      tag: 'fila-status',
      renotify: true,
      data: { url: window.location.pathname },
    } as NotificationOptions;
    void reg.showNotification(title, options);
  }, []);

  const poll = useCallback(async () => {
    const next = await fetchPosition(lookup);
    setLoaded(true);
    if (!next) return;

    const prev = prevRef.current;
    if (prev) {
      if (prev.status === 'queued' && next.status === 'visiting') {
        notify('Jalapão Monitor', 'Seu grupo entrou na água. Bom banho!');
      } else if (
        prev.status === 'queued' &&
        next.status === 'queued' &&
        next.groupsAhead < prev.groupsAhead &&
        next.groupsAhead <= 2
      ) {
        notify(
          'Jalapão Monitor',
          next.groupsAhead === 0
            ? 'Você é o próximo da fila — dirija-se à entrada.'
            : `Faltam ${next.groupsAhead} grupo(s) na sua frente.`,
        );
      }
    }
    prevRef.current = next;
    setView(next);
  }, [lookup, notify]);

  useEffect(() => {
    void ensureSw().then((reg) => {
      swRef.current = reg;
    });
    void poll();
    const id = setInterval(() => void poll(), POLL_MS);
    return () => clearInterval(id);
  }, [poll]);

  async function enableNotifications() {
    const reg = swRef.current ?? (await ensureSw());
    swRef.current = reg;
    if (!reg || typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifyOn(perm === 'granted');
    // Web Push real depende de VAPID no servidor (segredo #manual); quando
    // configurado via NEXT_PUBLIC_VAPID_PUBLIC_KEY a inscrição já fica pronta.
    if (perm === 'granted') {
      const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (vapid && reg.pushManager) {
        try {
          await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: vapid,
          });
        } catch {
          // Sem backend de push ainda — notificações locais seguem ativas.
        }
      }
    }
  }

  // ── Estados de carregamento/erro ─────────────────────────────────────
  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-jalapao-ground p-6">
        <p className="animate-pulse font-display text-2xl text-jalapao-text">
          Consultando sua posição…
        </p>
      </div>
    );
  }
  if (!view || view.status === 'not_found') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-jalapao-ground p-6 text-center">
        <h1 className="font-display text-3xl font-bold text-jalapao-text">
          Grupo não encontrado
        </h1>
        <p className="max-w-sm text-lg text-jalapao-textMuted">
          Confira o código do ticket ou peça ajuda ao monitor do atrativo.
        </p>
        <a
          href="/fila"
          className="rounded-xl bg-jalapao-primaryDeep px-6 py-3 font-display text-lg font-semibold text-white"
        >
          Buscar por código
        </a>
      </div>
    );
  }

  const inQueue = view.status === 'queued';
  const range =
    view.estimateMinMinutes !== null && view.estimateMaxMinutes !== null
      ? view.estimateMinMinutes === view.estimateMaxMinutes
        ? `~${view.estimateMinMinutes} min`
        : `~${view.estimateMinMinutes}–${view.estimateMaxMinutes} min`
      : null;

  return (
    <main className="flex min-h-screen flex-col items-center bg-jalapao-ground px-5 py-8 text-jalapao-text">
      <header className="mb-6 text-center">
        <p className="text-sm uppercase tracking-widest text-jalapao-textMuted">
          {view.placeLabel ?? 'Atrativo'}
        </p>
        {view.code && (
          <p className="mt-1 font-display text-2xl font-bold">
            Grupo {view.code}
          </p>
        )}
      </header>

      {/* Posição — tipografia grande */}
      <section className="flex flex-col items-center rounded-3xl bg-white px-10 py-8 shadow-sm">
        {inQueue ? (
          <>
            <p className="text-sm uppercase tracking-widest text-jalapao-textMuted">
              Sua posição
            </p>
            <p className="font-display text-8xl font-bold leading-none text-jalapao-primaryDeep">
              {view.position ?? '—'}
            </p>
            <p className="mt-2 text-xl text-jalapao-textMuted">
              {view.groupsAhead === 0
                ? 'Você é o próximo!'
                : `${view.groupsAhead} grupo(s) à frente · ${view.paxAhead} pessoa(s)`}
            </p>
          </>
        ) : (
          <p className="font-display text-4xl font-bold text-jalapao-secondaryDeep">
            {STATUS_LABEL[view.status] ?? view.status}
          </p>
        )}

        {inQueue && range && (
          <p className="mt-4 rounded-full bg-jalapao-terra px-5 py-2 text-lg font-medium">
            Espera estimada {range}
          </p>
        )}
      </section>

      {/* EVT-1 — programação do dia do atrativo: o turista descobre o
          churrasco/luau enquanto espera a vez. Tags glanceable, sanitizadas. */}
      {view.todayEvents.length > 0 && (
        <section className="mt-5 w-full max-w-sm rounded-2xl bg-white px-5 py-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-widest text-jalapao-secondaryDeep">
            Hoje no atrativo
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {view.todayEvents.map((e, i) => (
              <li key={i} className="flex items-center gap-2 text-lg">
                <span aria-hidden>
                  {e.kind === 'refeicao'
                    ? '🍴'
                    : e.kind === 'evento'
                      ? '🎵'
                      : e.kind === 'trilha'
                        ? '🥾'
                        : '📢'}
                </span>
                <span className="font-medium text-jalapao-text">
                  {e.title}
                  {e.timeLabel ? (
                    <span className="text-jalapao-textMuted"> · {e.timeLabel}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Opt-in de aviso */}
      {inQueue && !notifyOn && typeof Notification !== 'undefined' && (
        <button
          type="button"
          onClick={() => void enableNotifications()}
          className="mt-6 rounded-xl border-2 border-jalapao-primaryDeep px-6 py-3 font-display text-lg font-semibold text-jalapao-primaryDeep"
        >
          Avisar quando chegar minha vez
        </button>
      )}
      {notifyOn && inQueue && (
        <p className="mt-6 text-sm text-jalapao-textMuted">
          Aviso ativado — pode sair da página, avisamos você.
        </p>
      )}

      {/* PROX-01 — região do atrativo (descoberta na espera, sugestão ao sair) */}
      {view.placeLabel && (
        <NearbyRegionBlock anchorPlace={view.placeLabel} ticketStatus={view.status} />
      )}

      <footer className="mt-auto pt-8 text-center text-xs text-jalapao-textMuted">
        <p>
          Atualiza automaticamente a cada 20 s ·{' '}
          {new Date(view.updatedAtIso).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
        <p className="mt-1">Jalapão Monitor · Território do Jalapão</p>
      </footer>
    </main>
  );
}

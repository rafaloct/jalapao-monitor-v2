'use client';

/**
 * Cartão público de posição na fila (QUEUE-01) — tipografia grande para
 * leitura à distância no sol do cerrado, polling de 20 s no Wi-Fi do
 * atrativo e aviso na virada de estado ("faltam 2 grupos" / "entrou na
 * água") por dois canais independentes:
 *
 * 1. vibração + beep WebAudio na própria página — NÃO dependem de
 *    permissão de notificação (push falha em iOS e exige opt-in; aqui a
 *    página está aberta na mão do turista);
 * 2. Notification/Service Worker, quando o turista fez o opt-in.
 *
 * O polling é consciente de bateria: pausa com a aba oculta e dispara um
 * poll imediato ao voltar — bateria é recurso precioso em campo.
 *
 * Consumo: `/fila/[token]` (modo token) e `/fila` (modo código+atrativo).
 * Nunca renderiza PII de terceiros — a API já devolve somente campos
 * agregados/sanitizados (ver `lib/queue-position.ts`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueuePositionView } from '@/lib/queue-position';
import {
  groupsAheadText,
  interpolate,
  notificationGroupsAheadText,
  peopleAheadText,
  queueMovingText,
  queueStatusLabel,
} from '@/lib/fila-i18n';
import { ATRATIVOS_I18N } from '@/lib/atrativos-i18n';
import { localizeOffer } from '@/lib/offer-i18n';
import { useFilaLang } from './useFilaLang';
import NearbyRegionBlock from './NearbyRegionBlock';
import FilaLanguageToggle from './FilaLanguageToggle';
import { fmtTimeBRT } from '@/lib/tz';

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

type FetchResult =
  | { kind: 'ok'; view: QueuePositionView }
  | { kind: 'not_found' }
  | { kind: 'error' };

/** "Não encontrado" (404) e "sem conexão" (rede, 5xx) são respostas diferentes. */
async function fetchPosition(lookup: Lookup): Promise<FetchResult> {
  try {
    const res = await fetch(`/api/fila/posicao?${buildQuery(lookup)}`, {
      cache: 'no-store',
    });
    if (res.status === 404) return { kind: 'not_found' };
    if (!res.ok) return { kind: 'error' };
    return { kind: 'ok', view: (await res.json()) as QueuePositionView };
  } catch {
    return { kind: 'error' };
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

/** Chave pública VAPID (base64url) → bytes exigidos pelo `pushManager`. */
function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * Virada de estado relevante para o turista, detectada entre duas
 * posições consecutivas do polling (`prev` → `next`). Uma única fonte de
 * verdade alimenta o alerta local (vibração+beep) e a notificação push.
 */
type QueueTransition =
  | { kind: 'visiting' }
  | { kind: 'approaching'; groupsAhead: number };

/**
 * Devolve a transição relevante ou `null` quando nada mudou para o
 * turista. Regras: entrou na água (`queued`→`visiting`) ou a fila andou
 * até restarem ≤2 grupos à frente (inclui "você é o próximo", 0).
 */
function detectTransition(
  prev: QueuePositionView,
  next: QueuePositionView,
): QueueTransition | null {
  if (prev.status === 'queued' && next.status === 'visiting') {
    return { kind: 'visiting' };
  }
  if (
    prev.status === 'queued' &&
    next.status === 'queued' &&
    next.groupsAhead < prev.groupsAhead &&
    next.groupsAhead <= 2
  ) {
    return { kind: 'approaching', groupsAhead: next.groupsAhead };
  }
  return null;
}

/**
 * Beep curto (~880 Hz, ~250 ms, volume moderado) via WebAudio.
 * O envelope exponencial evita o "clique" de ligar o oscilador de uma
 * vez. Nunca lança exceção para o chamador — áudio é reforço opcional,
 * não fluxo crítico.
 */
function playBeep(ctx: AudioContext): void {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.3);
}

export default function QueueStatusClient({ lookup }: Props) {
  const [lang, , t] = useFilaLang();
  const [view, setView] = useState<QueuePositionView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [notFound, setNotFound] = useState(false);
  /** Instante da primeira falha desde a última consulta que deu certo. */
  const [offlineSince, setOfflineSince] = useState<Date | null>(null);
  const [notifyOn, setNotifyOn] = useState(false);
  /** Push real (#324): `null` = ainda não sabemos se o servidor oferece. */
  const [pushConfig, setPushConfig] = useState<{ enabled: boolean; publicKey: string | null } | null>(null);
  const [pushOn, setPushOn] = useState(false);
  const [notifyError, setNotifyError] = useState(false);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const swRef = useRef<ServiceWorkerRegistration | null>(null);
  const prevRef = useRef<QueuePositionView | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stringsRef = useRef(t);

  // O texto da notificação acompanha o idioma atual sem fazer a troca de
  // idioma reiniciar o polling (a UI usa `t` diretamente; só o callback
  // assíncrono precisa deste ref).
  useEffect(() => {
    stringsRef.current = t;
  }, [t]);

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

  /**
   * Destrava o AudioContext no primeiro gesto do usuário. A política de
   * autoplay dos browsers só permite som após interação — por isso o
   * contexto é criado lazily aqui (e não no mount) e `resume()` é chamado
   * dentro do gesto. Qualquer falha é engolida: áudio nunca pode quebrar
   * o fluxo da fila.
   */
  const unlockAudio = useCallback(() => {
    try {
      if (!audioCtxRef.current) {
        const Ctor =
          window.AudioContext ??
          (window as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return;
        audioCtxRef.current = new Ctor();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {
          // Permanece suspenso — o alerta degradará para vibrate-only.
        });
      }
    } catch {
      // Áudio é opcional — seguir silenciosamente.
    }
  }, []);

  /**
   * Alerta local da virada de estado — NÃO depende de permissão de
   * notificação nem de Service Worker. Vibra sempre que o hardware
   * permite (iOS não implementa `vibrate` — o `?.` absorve); o beep só
   * toca se o contexto já estiver `running` (destravado por gesto).
   * Contexto ausente/suspenso → degrada silenciosamente para vibrate-only.
   */
  const alertInPage = useCallback(() => {
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      // Alguns browsers lançam com a aba em segundo plano — ignorar.
    }
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state !== 'running') return;
    try {
      playBeep(ctx);
    } catch {
      // Idem — nunca propagar erro de áudio.
    }
  }, []);

  const poll = useCallback(async () => {
    const result = await fetchPosition(lookup);
    setLoaded(true);
    if (result.kind === 'error') {
      // Mantém a última posição e diz desde quando ela não se atualiza.
      setOfflineSince((prev) => prev ?? new Date());
      return;
    }
    setOfflineSince(null);
    if (result.kind === 'not_found') {
      setNotFound(true);
      return;
    }
    setNotFound(false);
    const next = result.view;

    const prev = prevRef.current;
    const transition = prev ? detectTransition(prev, next) : null;
    if (transition) {
      // Canal local primeiro: funciona mesmo sem opt-in de notificação.
      alertInPage();
      const strings = stringsRef.current;
      if (transition.kind === 'visiting') {
        notify('Jalapão Monitor', strings.notificationInWater);
      } else {
        notify(
          'Jalapão Monitor',
          transition.groupsAhead === 0
            ? strings.notificationNext
            : notificationGroupsAheadText(strings, transition.groupsAhead),
        );
      }
    }
    prevRef.current = next;
    setView(next);
  }, [lookup, notify, alertInPage]);

  useEffect(() => {
    void ensureSw().then((reg) => {
      swRef.current = reg;
    });

    // Polling consciente de bateria: com a aba oculta (celular no bolso,
    // turista vendo outra coisa) o intervalo pausa — bateria é preciosa em
    // campo. Ao voltar a `visible`, dispara um poll imediato (a posição
    // pode ter andado durante a ausência) e retoma o ciclo. `start` é
    // idempotente para nunca empilhar intervals — inclusive no
    // double-mount do StrictMode em dev, que passa duas vezes por aqui.
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (intervalId !== null) return;
      intervalId = setInterval(() => void poll(), POLL_MS);
    };
    const stop = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void poll();
        start();
      } else {
        // `hidden` e `prerender` — qualquer coisa fora da tela pausa.
        stop();
      }
    };

    // Carga inicial sempre roda, mesmo se a aba abrir oculta — sem ela a
    // página não renderiza nada quando o turista finalmente olhar.
    void poll();
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [poll]);

  // Destrava o áudio no primeiro gesto do turista (uma única vez por tipo
  // de evento — `once: true` desinscreve o listener após o primeiro
  // disparo). `touchstart` cobre rolagem/toque em mobile; `click` cobre
  // desktop. Sem gesto nenhum, o contexto nunca é criado e o alerta da
  // virada segue vibrate-only.
  useEffect(() => {
    const opts: AddEventListenerOptions = { once: true, passive: true };
    window.addEventListener('touchstart', unlockAudio, opts);
    window.addEventListener('click', unlockAudio, opts);
    return () => {
      window.removeEventListener('touchstart', unlockAudio);
      window.removeEventListener('click', unlockAudio);
    };
  }, [unlockAudio]);

  // Libera o AudioContext ao desmontar (navegação interna do hub).
  useEffect(() => {
    return () => {
      void audioCtxRef.current?.close().catch(() => {
        // Contexto já fechado ou indisponível — nada a fazer.
      });
    };
  }, []);

  // Push real (#324): pergunta ao servidor se há VAPID configurado e se
  // este aparelho já tem inscrição ativa. Sem push no servidor, a página
  // degrada para o comportamento anterior (alerta local, página aberta).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/fila/push', { cache: 'no-store' });
        if (!res.ok) return;
        const cfg = (await res.json()) as { enabled: boolean; publicKey: string | null };
        if (cancelled) return;
        setPushConfig(cfg);
        if (cfg.enabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const reg = swRef.current ?? (await ensureSw());
          swRef.current = reg;
          const existing = await reg?.pushManager?.getSubscription().catch(() => null);
          if (!cancelled && existing) {
            setPushOn(true);
            setNotifyOn(true);
          }
        }
      } catch {
        // Sem resposta do servidor: segue só o alerta local.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enableNotifications() {
    if (notifyBusy) return;
    setNotifyBusy(true);
    setNotifyError(false);
    try {
      const reg = swRef.current ?? (await ensureSw());
      swRef.current = reg;
      if (!reg || typeof Notification === 'undefined') return;
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
      setNotifyOn(true);

      // Com VAPID no servidor, inscreve de verdade e registra no Hub para
      // receber o aviso mesmo com a página fechada. Qualquer falha aqui
      // mantém o alerta local e mostra o erro com texto honesto.
      const queueToken = view?.token ?? (lookup.kind === 'token' ? lookup.token : null);
      if (pushConfig?.enabled && pushConfig.publicKey && reg.pushManager && queueToken) {
        try {
          const sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(pushConfig.publicKey),
          });
          const res = await fetch('/api/fila/push', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: queueToken, subscription: sub.toJSON(), lang }),
          });
          const body = (await res.json().catch(() => null)) as { subscribed?: boolean } | null;
          if (res.ok && body?.subscribed) {
            setPushOn(true);
          } else {
            setNotifyError(true);
          }
        } catch {
          setNotifyError(true);
        }
      }
    } finally {
      setNotifyBusy(false);
    }
  }

  async function disableNotifications() {
    if (notifyBusy) return;
    setNotifyBusy(true);
    try {
      const reg = swRef.current ?? (await ensureSw());
      swRef.current = reg;
      const existing = await reg?.pushManager?.getSubscription().catch(() => null);
      if (existing) {
        // Remove no servidor e no navegador; falha de rede não impede o
        // cancelamento local (resíduo é limpo no 404/410 do envio).
        await fetch('/api/fila/push', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        }).catch(() => {});
        await existing.unsubscribe().catch(() => {});
      }
      setPushOn(false);
      setNotifyOn(false);
      setNotifyError(false);
    } finally {
      setNotifyBusy(false);
    }
  }

  // ── Estados de carregamento/erro ─────────────────────────────────────
  if (!loaded) {
    return (
      <div
        lang={lang}
        className="flex min-h-screen items-center justify-center bg-jalapao-ground px-6 pb-6 pt-20"
      >
        <FilaLanguageToggle />
        <p className="animate-pulse font-display text-2xl text-jalapao-text">
          {t.loading}
        </p>
      </div>
    );
  }
  if (!view && !notFound) {
    // Nenhuma consulta deu certo ainda: problema de conexão, não de código.
    return (
      <div
        lang={lang}
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-jalapao-ground px-6 pb-6 pt-20 text-center"
        role="alert"
      >
        <FilaLanguageToggle />
        <h1 className="font-display text-3xl font-bold text-jalapao-text">
          {t.connectionErrorTitle}
        </h1>
        <p className="max-w-sm text-lg text-jalapao-textMuted">
          {t.connectionErrorBody}
        </p>
        <button
          type="button"
          onClick={() => void poll()}
          className="min-h-[48px] rounded-xl bg-jalapao-primaryDeep px-6 py-3 font-display text-lg font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
        >
          {t.retry}
        </button>
      </div>
    );
  }
  if (!view || notFound || view.status === 'not_found') {
    return (
      <div
        lang={lang}
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-jalapao-ground px-6 pb-6 pt-20 text-center"
      >
        <FilaLanguageToggle />
        <h1 className="font-display text-3xl font-bold text-jalapao-text">
          {t.notFoundTitle}
        </h1>
        <p className="max-w-sm text-lg text-jalapao-textMuted">
          {t.notFoundBody}
        </p>
        <a
          href="/fila"
          className="rounded-xl bg-jalapao-primaryDeep px-6 py-3 font-display text-lg font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
        >
          {t.notFoundCta}
        </a>
      </div>
    );
  }

  const inQueue = view.status === 'queued';
  // Pós-água: quem entrou na água (`visiting`) ou já saiu (`exited`) passou
  // da ansiedade da fila — a descoberta (eventos do dia + região) sobe para
  // imediatamente após o cartão de status. Na fila, a ordem original se
  // mantém: eventos depois do cartão, região no fim da página.
  const postWater = view.status === 'visiting' || view.status === 'exited';
  const range =
    view.estimateMinMinutes !== null && view.estimateMaxMinutes !== null
      ? view.estimateMinMinutes === view.estimateMaxMinutes
        ? `~${view.estimateMinMinutes} min`
        : `~${view.estimateMinMinutes}–${view.estimateMaxMinutes} min`
      : null;

  // Seções extraídas uma única vez e compostas em ordem condicional abaixo
  // — sem duplicar JSX entre os estados `queued` e pós-água.

  // EVT-1 — programação do dia do atrativo: o turista descobre o
  // churrasco/luau enquanto espera a vez. Tags glanceable, sanitizadas.
  const eventsSection =
    view.todayEvents.length > 0 ? (
      <section className="mt-5 w-full max-w-sm rounded-2xl bg-white px-5 py-4 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-jalapao-secondaryDeep">
          {t.eventsToday}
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
              <span lang="pt-BR" className="font-medium text-jalapao-text">
                {e.title}
                {e.timeLabel ? (
                  <span className="text-jalapao-textMuted"> · {e.timeLabel}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {lang !== 'pt' && <p className="mt-2 text-xs text-jalapao-textMuted">{t.eventsOriginalNote}</p>}
      </section>
    ) : null;

  const offers = view.todayOffers.map((offer) => ({ offer, text: localizeOffer(offer, lang) }));
  const offersSection =
    offers.length > 0 ? (
      <section className="mt-5 w-full max-w-sm rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-900">
          {t.offersToday}
        </p>
        <ul className="mt-3 flex flex-col gap-4">
          {offers.map(({ offer, text }, index) => (
            <li key={`${offer.place.placeId}-${offer.title}-${index}`}>
              <div className="flex items-baseline justify-between gap-3">
                <p lang={text.lang.title} className="font-display text-xl font-bold text-jalapao-text">
                  {text.title}
                </p>
                {text.price && (
                  <span className="shrink-0 font-semibold text-amber-950">
                    {text.price}
                  </span>
                )}
              </div>
              {text.body && (
                <p lang={text.lang.body} className="mt-1 text-jalapao-textMuted">{text.body}</p>
              )}
              <p className="mt-1 text-sm text-jalapao-textMuted">
                {text.contact}
                {text.meetingPoint && <span lang={text.lang.meetingPoint}> · {text.meetingPoint}</span>}
                {` · ${interpolate(t.offerUntil, { time: fmtTimeBRT(new Date(offer.validTo)) })}`}
                {offer.maxPax ? ` · ${interpolate(t.offerSpots, { count: offer.maxPax })}` : ''}
              </p>
              {text.original && (
                <p className="mt-1 text-xs text-jalapao-textMuted">{ATRATIVOS_I18N[lang].offers.originalNote}</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  // PROX-01 — região do atrativo (descoberta na espera, sugestão ao sair)
  const regionBlock = view.placeLabel ? (
    <NearbyRegionBlock anchorPlace={view.placeLabel} ticketStatus={view.status} />
  ) : null;

  return (
    <main
      lang={lang}
      className="flex min-h-screen flex-col items-center bg-jalapao-ground px-5 pb-8 pt-20 text-jalapao-text"
    >
      <FilaLanguageToggle />
      <header className="mb-6 text-center">
        <p className="text-sm uppercase tracking-widest text-jalapao-textMuted">
          {view.placeLabel ?? t.attractionFallback}
        </p>
        {view.code && (
          <p className="mt-1 font-display text-2xl font-bold">
            {interpolate(t.groupLabel, { code: view.code })}
          </p>
        )}
      </header>

      {/* Posição — tipografia grande */}
      <section className="flex flex-col items-center rounded-3xl bg-white px-10 py-8 shadow-sm">
        {inQueue ? (
          <>
            <p className="text-sm uppercase tracking-widest text-jalapao-textMuted">
              {t.yourPosition}
            </p>
            <p className="font-display text-8xl font-bold leading-none text-jalapao-primaryDeep">
              {view.position ?? '—'}
            </p>
            <p className="mt-2 text-xl text-jalapao-textMuted">
              {view.groupsAhead === 0
                ? t.next
                : `${groupsAheadText(t, view.groupsAhead)} · ${peopleAheadText(t, view.paxAhead)}`}
            </p>
            {/* Confirmação de movimento (NN/g virtual queues): o que reduz a
                ansiedade não é o número, é ver que a fila anda. Só renderiza
                quando houve avanço real — zero não vira mensagem de desânimo. */}
            {(view.positionsAdvanced ?? 0) > 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-base font-medium text-emerald-800">
                <span aria-hidden>✓</span>{' '}
                {queueMovingText(t, view.positionsAdvanced ?? 0)}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="font-display text-4xl font-bold text-jalapao-secondaryDeep">
              {queueStatusLabel(t, view.status)}
            </p>
            {view.status === 'unknown' && (
              <p className="mt-3 max-w-xs text-center text-lg text-jalapao-textMuted">{t.statusUnknownBody}</p>
            )}
          </>
        )}

        {inQueue && range && (
          <p className="mt-4 rounded-full bg-jalapao-terra px-5 py-2 text-lg font-medium">
            {t.estimatedWait} {range}
          </p>
        )}
      </section>

      {/* Hierarquia pós-água: em `visiting`/`exited`, eventos e região
          aparecem imediatamente após o cartão — o botão de aviso não se
          aplica nesses estados (é guardado por `inQueue` abaixo). Na fila,
          somente os eventos ficam aqui; a região continua no fim. */}
      {postWater ? (
        <>
          {eventsSection}
          {offersSection}
          {regionBlock}
        </>
      ) : (
        <>
          {eventsSection}
          {offersSection}
        </>
      )}

      {/* Opt-in de aviso — texto honesto: com push real no servidor, o
          aviso chega com a página fechada; sem ele, só nesta página. */}
      {inQueue && typeof Notification !== 'undefined' && (
        <div className="mt-6 flex max-w-sm flex-col items-center gap-3 text-center">
          {!notifyOn ? (
            <>
              <button
                type="button"
                disabled={notifyBusy}
                onClick={() => void enableNotifications()}
                className="min-h-[48px] rounded-xl border-2 border-jalapao-primaryDeep px-6 py-3 font-display text-lg font-semibold text-jalapao-primaryDeep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep disabled:opacity-60"
              >
                {t.notifyMe}
              </button>
              <p className="text-sm text-jalapao-textMuted">
                {pushConfig?.enabled ? t.notifyExplainPush : t.notifyExplainLocal}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-jalapao-textMuted">
                {pushOn ? t.notifyPushOn : t.notifyOn}
              </p>
              <button
                type="button"
                disabled={notifyBusy}
                onClick={() => void disableNotifications()}
                className="min-h-[48px] rounded-xl border-2 border-jalapao-textMuted px-6 py-3 font-display text-base font-semibold text-jalapao-textMuted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-textMuted disabled:opacity-60"
              >
                {t.notifyOff}
              </button>
            </>
          )}
          {notifyError && (
            <p role="alert" className="text-sm font-medium text-jalapao-warn">
              {t.notifyError}
            </p>
          )}
        </div>
      )}

      {/* Região no fim da página somente enquanto o turista ainda espera
          na fila — pós-água ela já subiu para junto do cartão. */}
      {!postWater && regionBlock}

      <footer className="mt-auto pt-8 text-center text-xs text-jalapao-textMuted">
        {offlineSince ? (
          <p role="status" className="font-semibold text-jalapao-warn">
            {interpolate(t.offlineSince, {
              time: fmtTimeBRT(offlineSince),
              data: fmtTimeBRT(new Date(view.updatedAtIso)),
            })}
          </p>
        ) : (
          <p>
            {t.autoRefresh} ·{' '}
            {fmtTimeBRT(new Date(view.updatedAtIso))}
          </p>
        )}
        <p className="mt-1">{t.brandFooter}</p>
        <a
          href="/atrativos"
          className="mt-3 block min-h-[24px] font-semibold text-jalapao-primaryDeep underline decoration-jalapao-primary/40 underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
        >
          {t.footerAttractionsLink}
        </a>
        {/* Aresta comercial do grafo: a página da fila é a superfície pública
            de maior tráfego do sistema — o dono de atrativo que a vive como
            turista precisa de um caminho de saída para o produto. target blank
            para nunca perder a posição na fila. */}
        <a
          href="/participar"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block min-h-[24px] font-medium text-jalapao-primaryDeep underline decoration-jalapao-primary/40 underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
        >
          {t.footerOwnerLink}
        </a>
      </footer>
    </main>
  );
}

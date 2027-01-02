'use client';

/**
 * Situação ao vivo das páginas públicas de atrativos.
 *
 * O servidor já entrega a situação no HTML (funciona sem JS e com sinal
 * fraco). Este provedor só atualiza os números a cada minuto pelo endpoint
 * leve `/api/atrativos/situacao`, pausando com a aba oculta para poupar
 * bateria e dados — mesmo padrão do visor da fila.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  hasMeasurementToday,
  type AttractionSituation,
  type SituationLevel,
} from '@/lib/public-attractions';
import { lastKnownSituation, rememberSituation } from '@/lib/sw-atrativos-cache';
import { dateBRTStr, fmtTimeBRT, isTodayBRT, offlineDataLabel } from '@/lib/tz';
import { situationMarkerSvg } from '@/lib/situation-colors';
import { atrativosUnitLabel, formatDayMonth, interpolate, type AtrativosLang } from '@/lib/atrativos-i18n';
import { useAtrativosLang } from './AtrativosLang';

const REFRESH_MS = 60_000;
/** Sem sinal, tenta mais vezes: nem todo aparelho avisa quando a rede volta. */
const RETRY_MS = 15_000;
/** Sinal que conecta e não entrega: desiste, para o dado velho ganhar o aviso. */
const FETCH_TIMEOUT_MS = 10_000;
/** Dado que perdeu três ciclos não é mais "agora", mesmo antes de a busca falhar. */
const STALE_MS = 3 * REFRESH_MS;

interface LiveState {
  situacoes: Record<string, AttractionSituation>;
  updatedAt: string;
  /** A última tentativa de atualizar falhou (sem rede ou servidor fora). */
  failed: boolean;
  /**
   * O dado da tela não é o de agora: a atualização falhou ou a página veio de
   * uma cópia e a primeira busca ainda não voltou.
   */
  stale: boolean;
}

interface LiveContextValue extends LiveState {
  /** Busca agora, sem esperar o próximo ciclo; falha vira `failed`, nunca exceção. */
  refresh: () => Promise<void>;
}

const LiveContext = createContext<LiveContextValue | null>(null);

export function LiveSituationProvider({
  initial,
  initialUpdatedAt,
  children,
}: {
  initial: Record<string, AttractionSituation>;
  initialUpdatedAt: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<LiveState>({ situacoes: initial, updatedAt: initialUpdatedAt, failed: false, stale: false });
  const loadRef = useRef<() => Promise<void>>(async () => {});
  const refresh = useCallback(() => loadRef.current(), []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/atrativos/situacao', {
          cache: 'no-store',
          ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) } : {}),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as {
          generatedAt?: string;
          situacoes?: Record<string, AttractionSituation>;
        };
        if (!body.situacoes || !body.generatedAt) throw new Error('resposta incompleta');
        if (cancelled) return;
        setState({ situacoes: body.situacoes, updatedAt: body.generatedAt, failed: false, stale: false });
        void rememberSituation({ situacoes: body.situacoes, generatedAt: body.generatedAt });
      } catch {
        // Sem rede: mantém o último dado e o horário dele (nunca finge
        // atualização) e avisa que a atualização falhou.
        markFailed();
      }
    };
    const markFailed = () => {
      if (cancelled) return;
      setState((prev) => (prev.failed ? prev : { ...prev, failed: true, stale: true }));
      void showLastKnown();
    };
    // A cópia da página pode ser mais velha que o último dado que chegou com ela aberta.
    const showLastKnown = async () => {
      const known = await lastKnownSituation();
      if (cancelled || !known) return;
      setState((prev) =>
        prev.stale && Date.parse(known.generatedAt) > Date.parse(prev.updatedAt)
          ? { ...prev, situacoes: known.situacoes, updatedAt: known.generatedAt }
          : prev,
      );
    };
    loadRef.current = load;
    let id: ReturnType<typeof setInterval> | null = setInterval(() => void load(), REFRESH_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void load();
        if (id === null) id = setInterval(() => void load(), REFRESH_MS);
      } else if (id !== null) {
        clearInterval(id);
        id = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    // Sem conexão o selo aparece na hora, sem esperar o próximo ciclo; ao
    // voltar o sinal, tenta atualizar já em vez de esperar o minuto.
    const onOffline = markFailed;
    const onOnline = () => void load();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    // Página vinda do cache do service worker (#268): o dado já nasceu velho.
    // Confere a rede já na abertura — sem isso ela diria "atualizado às
    // <hora velha>" por até um minuto, e sem conexão o selo nunca chegaria
    // antes do primeiro ciclo. Página fresca do servidor não paga a busca.
    const initialMs = Date.parse(initialUpdatedAt);
    if (Date.now() - initialMs > STALE_MS) {
      setState((prev) => ({ ...prev, stale: true }));
      void showLastKnown();
    }
    if (!navigator.onLine) onOffline();
    // Com o worker no controle, até a página "fresca" pode ser cópia: o aparelho
    // se diz conectado e nada passa.
    else if (
      !Number.isFinite(initialMs) ||
      Date.now() - initialMs > REFRESH_MS ||
      navigator.serviceWorker?.controller
    ) {
      void load();
    }
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      if (id !== null) clearInterval(id);
    };
    // initialUpdatedAt é o carimbo da entrega do servidor; só vale na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { failed } = state;
  useEffect(() => {
    if (!failed) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void loadRef.current();
    }, RETRY_MS);
    return () => clearInterval(id);
  }, [failed]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

/** Estado ao vivo inteiro — o mapa recolore os marcadores com a mesma atualização da lista. */
export function useLiveSituations(): LiveContextValue | null {
  return useContext(LiveContext);
}

/** True quando pelo menos um atrativo da listagem tem registro/telemetria ativa. */
export function useHasAnyLiveTelemetry(): boolean {
  const ctx = useContext(LiveContext);
  if (!ctx) return false;
  return Object.values(ctx.situacoes).some((s) => s.level !== 'sem_registro');
}

function useSituation(id: string, fallback: AttractionSituation): AttractionSituation {
  const ctx = useContext(LiveContext);
  return ctx?.situacoes[id] ?? fallback;
}

const BADGE_CLASS: Record<SituationLevel, string> = {
  livre: 'bg-jalapao-okBg text-jalapao-ok border-jalapao-ok/30',
  movimentado: 'bg-jalapao-warnBg text-jalapao-warn border-jalapao-warn/30',
  lotado: 'bg-jalapao-dangerBg text-jalapao-danger border-jalapao-danger/30',
  sem_registro: 'bg-jalapao-terra text-jalapao-textMuted border-jalapao-border',
  fechado: 'bg-jalapao-terra text-jalapao-textMuted border-jalapao-border',
};


/** Símbolo da situação (o mesmo do marcador do mapa): nunca só cor. */
export function SituationGlyph({ level, size = 16 }: { level: SituationLevel; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0"
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: situationMarkerSvg(level, size, null) }}
    />
  );
}

export function SituationBadge({
  id,
  fallback,
  look = 'default',
  hideWhenNoLive = false,
}: {
  id: string;
  fallback: AttractionSituation;
  /** 'triovia' = etiqueta da paleta TrioVia (mapa e região). */
  look?: 'default' | 'triovia';
  /** Oculta o selo "Sem registro recente" repetido nos cards quando 0 atrativos têm telemetria ativa. */
  hideWhenNoLive?: boolean;
}) {
  const s = useSituation(id, fallback);
  const hasAnyLive = useHasAnyLiveTelemetry();
  const stale = useContext(LiveContext)?.stale ?? false;
  const { t } = useAtrativosLang();
  if (hideWhenNoLive && !hasAnyLive && s.level === 'sem_registro') {
    return null;
  }
  return (
    <span
      className={
        look === 'triovia'
          ? 'inline-flex items-center gap-1.5 border-2 border-[#161D22] bg-[#FFFDF8] px-2 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#161D22]'
          : `inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${BADGE_CLASS[s.level]}`
      }
    >
      <SituationGlyph level={s.level} />
      <span>
        <span className="sr-only">{stale ? t.situation.srPrefixStale : t.situation.srPrefix}</span>
        {t.situation[s.level]}
      </span>
    </span>
  );
}

/** Aviso único e discreto quando nenhum atrativo tem telemetria ao vivo no momento (issue #495). */
export function NoLiveTelemetryNotice() {
  const hasAnyLive = useHasAnyLiveTelemetry();
  const { t } = useAtrativosLang();
  if (hasAnyLive) return null;
  return (
    <p
      role="status"
      data-testid="no-live-telemetry-notice"
      className="mt-4 rounded-xl border border-jalapao-border bg-jalapao-surface px-4 py-3 text-sm text-jalapao-textMuted"
    >
      {t.index.noLiveTelemetryBanner}
    </p>
  );
}

function timeBRT(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : fmtTimeBRT(d);
}

/** "01/01" quando o dado não é de hoje (BRT): só a hora faria o de ontem passar por recente. */
export function dayIfNotToday(iso: string | null | undefined, lang: AtrativosLang): string | null {
  const d = new Date(iso ?? '');
  if (Number.isNaN(d.getTime()) || isTodayBRT(d)) return null;
  return formatDayMonth(dateBRTStr(d), lang);
}

/**
 * Selo "dados de hh:mm (sem conexão)" (#268): só quando a atualização
 * falhou ou o aparelho está sem rede. A hora é a do último dado que chegou
 * (tz.ts, BRT), para a cópia em cache nunca parecer situação ao vivo.
 */
export function OfflineDataSeal({ onDark = false }: { onDark?: boolean }) {
  const ctx = useContext(LiveContext);
  const { t, lang } = useAtrativosLang();
  const day = dayIfNotToday(ctx?.updatedAt, lang);
  const label = ctx?.failed
    ? offlineDataLabel(ctx.updatedAt, day ? t.offline.dataSealDate : t.offline.dataSeal, day ?? undefined)
    : null;
  if (!label) return null;
  return (
    <span
      role="status"
      className={
        onDark
          ? 'inline-flex items-center rounded-full border border-white/60 bg-black/55 px-2.5 py-1 text-xs font-semibold text-white'
          : 'inline-flex items-center rounded-full border border-jalapao-warn/40 bg-jalapao-warnBg px-2.5 py-1 text-xs font-semibold text-jalapao-warn'
      }
    >
      {label}
    </span>
  );
}

/**
 * Hora da última atualização que deu certo. Com sinal fraco a busca falha e
 * o dado fica velho: o selo sem conexão é o aviso disso para o turista.
 */
export function UpdatedAt({ onDark = false }: { onDark?: boolean } = {}) {
  const ctx = useContext(LiveContext);
  const { t } = useAtrativosLang();
  const time = timeBRT(ctx?.updatedAt);
  if (!time) return null;
  if (ctx?.failed) return <OfflineDataSeal onDark={onDark} />;
  return (
    <p className={`text-xs ${onDark ? 'text-white/85' : 'text-jalapao-textMuted'}`} aria-live="polite">
      {interpolate(t.situation.updatedAt, { time })}
    </p>
  );
}

/** "último às HH:MM" curto, para ficar ao lado do selo sobre a foto. */
export function LastActivityShort({ id, fallback }: { id: string; fallback: AttractionSituation }) {
  const s = useSituation(id, fallback);
  const { t } = useAtrativosLang();
  const time = timeBRT(s.lastActivityAt);
  if (!time) return null;
  return (
    <span className="text-sm font-medium text-white drop-shadow">
      {interpolate(t.situation.lastActivityShort, { time })}
    </span>
  );
}

export function SituationPanel({
  id,
  fallback,
  unit,
  isFervedouro,
}: {
  id: string;
  fallback: AttractionSituation;
  unit: string;
  isFervedouro: boolean;
}) {
  const s = useSituation(id, fallback);
  const { t } = useAtrativosLang();
  const lastActivity = timeBRT(s.lastActivityAt);
  const levelText =
    s.level === 'lotado' && s.dailyQuotaReached
      ? t.situation.levelText.lotadoQuota
      : t.situation.levelText[s.level];
  const unitText = atrativosUnitLabel(t, unit);
  return (
    <div className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-jalapao-text">{t.situation.label}</h2>
        <SituationBadge id={id} fallback={fallback} />
      </div>
      <p className="mt-2 text-base text-jalapao-textMuted">{levelText}</p>
      {/* Sem medição hoje os zeros somem (#268): "0 pessoas / 0 grupos" sem
          nenhum registro no dia parece medida de vazio, e não é. */}
      {hasMeasurementToday(s) && (
      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-jalapao-ground p-3">
          <dt className="text-xs font-medium uppercase tracking-wide text-jalapao-textMuted">
            {isFervedouro ? t.situation.inWater : t.situation.onSite}
          </dt>
          <dd className="mt-1 font-display text-2xl font-bold text-jalapao-text">
            {s.occupancy}{' '}
            <span className="text-sm font-normal text-jalapao-textMuted">{unitText}</span>
          </dd>
          {s.limit !== null && (
            <p className="mt-0.5 text-xs text-jalapao-textMuted">
              {interpolate(t.situation.visitLimit, { limit: s.limit, unit: unitText })}
            </p>
          )}
        </div>
        {(isFervedouro || s.queueGroups > 0) && (
        <div className="rounded-xl bg-jalapao-ground p-3">
          <dt className="text-xs font-medium uppercase tracking-wide text-jalapao-textMuted">
            {t.situation.inQueue}
          </dt>
          <dd className="mt-1 font-display text-2xl font-bold text-jalapao-text">
            {s.queueGroups}{' '}
            <span className="text-sm font-normal text-jalapao-textMuted">
              {s.queueGroups === 1 ? t.situation.group : t.situation.groups}
            </span>
          </dd>
          {s.queuePax > 0 && (
            <p className="mt-0.5 text-xs text-jalapao-textMuted">
              {interpolate(s.queuePax === 1 ? t.situation.peopleWaitingOne : t.situation.peopleWaiting, {
                count: s.queuePax,
              })}
            </p>
          )}
        </div>
        )}
      </dl>
      )}
      <div className="mt-3 space-y-1">
        {lastActivity ? (
          <p className="text-xs text-jalapao-textMuted">
            {interpolate(t.situation.lastActivityFull, { time: lastActivity })}
          </p>
        ) : s.occupancy === 0 && s.queueGroups === 0 ? (
          // Sem gente nem fila: aí sim "nada hoje" é verdade. Com gente vinda
          // de ontem ou de reserva, calar é melhor que contradizer o número.
          <p className="text-xs text-jalapao-textMuted">{t.situation.noActivityToday}</p>
        ) : null}
        <UpdatedAt />
      </div>
      <p className="mt-2 text-xs text-jalapao-textMuted">{t.situation.estimateNote}</p>
    </div>
  );
}

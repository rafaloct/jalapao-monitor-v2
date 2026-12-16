'use client';

/**
 * Situação ao vivo das páginas públicas de atrativos.
 *
 * O servidor já entrega a situação no HTML (funciona sem JS e com sinal
 * fraco). Este provedor só atualiza os números a cada minuto pelo endpoint
 * leve `/api/atrativos/situacao`, pausando com a aba oculta para poupar
 * bateria e dados — mesmo padrão do visor da fila.
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AttractionSituation, SituationLevel } from '@/lib/public-attractions';
import { fmtTimeBRT } from '@/lib/tz';
import { situationMarkerSvg } from '@/lib/situation-colors';
import { atrativosUnitLabel, interpolate } from '@/lib/atrativos-i18n';
import { useAtrativosLang } from './AtrativosLang';

const REFRESH_MS = 60_000;

interface LiveState {
  situacoes: Record<string, AttractionSituation>;
  updatedAt: string;
  /** A última tentativa de atualizar falhou (sem rede ou servidor fora). */
  failed: boolean;
}

const LiveContext = createContext<LiveState | null>(null);

export function LiveSituationProvider({
  initial,
  initialUpdatedAt,
  children,
}: {
  initial: Record<string, AttractionSituation>;
  initialUpdatedAt: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<LiveState>({ situacoes: initial, updatedAt: initialUpdatedAt, failed: false });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/atrativos/situacao', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as {
          generatedAt?: string;
          situacoes?: Record<string, AttractionSituation>;
        };
        if (!body.situacoes || !body.generatedAt) throw new Error('resposta incompleta');
        if (!cancelled) setState({ situacoes: body.situacoes, updatedAt: body.generatedAt, failed: false });
      } catch {
        // Sem rede: mantém o último dado e o horário dele (nunca finge
        // atualização) e avisa que a atualização falhou.
        if (!cancelled) setState((prev) => (prev.failed ? prev : { ...prev, failed: true }));
      }
    };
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
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (id !== null) clearInterval(id);
    };
  }, []);

  return <LiveContext.Provider value={state}>{children}</LiveContext.Provider>;
}

/** Estado ao vivo inteiro — o mapa recolore os marcadores com a mesma atualização da lista. */
export function useLiveSituations(): LiveState | null {
  return useContext(LiveContext);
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
}: {
  id: string;
  fallback: AttractionSituation;
  /** 'triovia' = etiqueta da paleta TrioVia (mapa e região). */
  look?: 'default' | 'triovia';
}) {
  const s = useSituation(id, fallback);
  const { t } = useAtrativosLang();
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
        <span className="sr-only">{t.situation.srPrefix}</span>
        {t.situation[s.level]}
      </span>
    </span>
  );
}

function timeBRT(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : fmtTimeBRT(d);
}

/**
 * Hora da última atualização que deu certo. Com sinal fraco a busca falha e
 * o dado fica velho: a hora é o único aviso disso para o turista.
 */
export function UpdatedAt() {
  const ctx = useContext(LiveContext);
  const { t } = useAtrativosLang();
  const time = timeBRT(ctx?.updatedAt);
  if (!time) return null;
  if (ctx?.failed) {
    return (
      <p className="text-xs font-medium text-jalapao-warn" role="status">
        {interpolate(t.situation.updateFailed, { time })}
      </p>
    );
  }
  return (
    <p className="text-xs text-jalapao-textMuted" aria-live="polite">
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

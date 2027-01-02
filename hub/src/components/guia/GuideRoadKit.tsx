'use client';

/**
 * Fichas para a estrada. Quem guia consulta a lista na cidade e abre a ficha no
 * caminho, já sem sinal: enquanto há rede, a página guarda todas, uma de cada
 * vez para não pesar no servidor, e diz quando está pronta.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleCheck, Download } from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { useLiveSituations } from '@/components/atrativos/LiveSituation';
import { interpolate } from '@/lib/atrativos-i18n';
import { guideCardHref } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';
import { countSavedPages, keepPageOffline } from '@/lib/sw-atrativos-cache';

/** O texto da ficha muda pouco; a situação dentro dela é sempre a última recebida. */
const MAX_AGE_MS = 24 * 3600_000;
/** Primeiro a página aberta fica pronta; as fichas vêm depois. */
const START_MS = 2_000;
const PAUSE_MS = 150;
const MAX_FAILURES = 3;
/** Média medida em produção, comprimida (33 fichas, 376 KB). */
const KB_PER_PAGE = 12;

/** Economia de dados ligada ou rede 2G: só guarda se a pessoa pedir. */
function shouldAsk(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(c?.saveData) || /2g$/.test(c?.effectiveType ?? '');
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function GuideRoadKit({ ids }: { ids: string[] }) {
  const { lang } = useAtrativosLang();
  const t = SITE_I18N[lang].guide;
  const live = useLiveSituations();
  const stale = live?.stale ?? false;
  const key = ids.join(',');
  const paths = useMemo(() => key.split(',').filter(Boolean).map(guideCardHref), [key]);
  const total = paths.length;
  // A contagem vale para o idioma em que foi feita: trocar de idioma recomeça do zero,
  // em vez de dizer "pronto" com fichas que ainda vão chegar.
  const [count, setCount] = useState<{ lang: string; saved: number } | null>(null);
  const saved = count === null ? null : count.lang === lang ? count.saved : 0;
  const [asking, setAsking] = useState(false);
  const [running, setRunning] = useState(false);
  /** Rodada em curso; trocar de idioma ou sair da página invalida a anterior. */
  const round = useRef(0);
  const doneFor = useRef('');

  const run = useCallback(async () => {
    const mine = ++round.current;
    const active = () => mine === round.current && navigator.onLine && document.visibilityState === 'visible';
    setAsking(false);
    setRunning(true);
    // O mapa das fichas vem num arquivo à parte, que só carrega dentro delas:
    // buscado aqui, entra nos arquivos guardados com a primeira.
    await import('@/components/mapa/TerritoryMapInner').catch(() => {});
    let ok = 0;
    let failures = 0;
    for (const path of paths) {
      if (!active() || failures >= MAX_FAILURES) break;
      if (await keepPageOffline(path, MAX_AGE_MS)) {
        ok++;
        failures = 0;
      } else failures++;
      if (mine !== round.current) return;
      setCount((prev) => ({ lang, saved: Math.max(prev?.lang === lang ? prev.saved : 0, ok) }));
      await pause(PAUSE_MS);
    }
    if (mine !== round.current) return;
    if (ok === paths.length) doneFor.current = `${lang}|${key}`;
    setRunning(false);
    const final = await countSavedPages(paths, !navigator.onLine);
    if (final !== null && mine === round.current) setCount({ lang, saved: final });
  }, [paths, key, lang]);

  // A cada situação que chega, retoma o que faltou; sem sinal, só conta o que há.
  const updatedAt = live?.updatedAt;
  const busy = useRef(false);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const found = await countSavedPages(paths, stale || !navigator.onLine);
      if (cancelled || found === null || busy.current) return;
      setCount({ lang, saved: found });
      if (stale || !navigator.onLine || doneFor.current === `${lang}|${key}`) return;
      if (found < paths.length && shouldAsk()) {
        setAsking(true);
        return;
      }
      busy.current = true;
      await run();
      busy.current = false;
    }, stale ? 0 : START_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [paths, key, lang, stale, updatedAt, run]);

  useEffect(
    () => () => {
      round.current++;
    },
    [lang],
  );

  if (saved === null || total === 0) return null;
  if (asking && !stale) {
    return (
      <button type="button" onClick={() => void run()} className="btn-secondary mt-2">
        <Download aria-hidden="true" size={18} className="shrink-0" />
        {interpolate(t.roadAsk, { total, kb: total * KB_PER_PAGE })}
      </button>
    );
  }
  const ready = saved >= total;
  return (
    <p className="mt-1 flex items-start gap-2 text-sm text-jalapao-textMuted">
      {ready ? (
        <CircleCheck aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-jalapao-ok" />
      ) : (
        <Download aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
      )}
      {/* Só o resultado é anunciado: 33 avisos seguidos atrapalhariam o leitor de tela. */}
      <span role={ready ? 'status' : undefined} className="tabular-nums">
        {ready
          ? interpolate(t.roadReady, { total })
          : interpolate(running ? t.roadSaving : t.roadPartial, { saved, total })}
      </span>
    </p>
  );
}

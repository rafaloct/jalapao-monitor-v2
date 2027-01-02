'use client';

import { WifiOff } from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { atrativosLocale, interpolate } from '@/lib/atrativos-i18n';
import { TV_I18N } from '@/lib/tv-i18n';
import { dayLabelBRT, fmtTimeBRT } from '@/lib/tz';

interface TvHeaderProps {
  mode: 'territory' | 'place';
  clockNow: Date;
  lastUpdate: Date | null;
  realtimeConnected: boolean;
  syncError: boolean;
  /** Base só com dados sintéticos: aviso permanente na tela. */
  demo: boolean;
  pollIntervalSeconds: number;
}

/** Hora BRT em plaquetas grandes (HH:MM), como relógio de saguão. */
function ClockFlaps({ time }: { time: string }) {
  const tile =
    'relative inline-flex items-center justify-center w-[54px] h-[76px] rounded-[7px] ' +
    'bg-gradient-to-b from-[#232428] via-[#1A1B1E] to-[#121315] ' +
    'shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_2px_0_rgba(0,0,0,.6)] ' +
    'text-[56px] font-bold tabular-nums leading-none text-[#F4F1EA]';
  return (
    <span className="inline-flex items-center gap-[5px]" aria-label={time} role="img">
      {time.split('').map((ch, i) =>
        ch === ':' ? (
          <span key={i} className="px-1 text-[48px] font-bold text-[#FFC83D]" aria-hidden="true">
            :
          </span>
        ) : (
          <span
            key={`${i}-${ch}`}
            className={`${tile} motion-safe:animate-[tvflap_.45s_cubic-bezier(.2,.7,.3,1)_both]`}
            aria-hidden="true"
          >
            {ch}
            <span className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-black/70" />
          </span>
        ),
      )}
    </span>
  );
}

export function TvHeader({
  mode,
  clockNow,
  lastUpdate,
  realtimeConnected,
  syncError,
  demo,
  pollIntervalSeconds,
}: TvHeaderProps) {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang].header;
  const title = mode === 'place' ? t.place : t.territory;

  return (
    <header className="w-full shrink-0 bg-[#0B0B0C] border-b-4 border-[#FFC83D]">
      <div className="w-full px-8 h-[118px] flex items-center justify-between gap-8">
        <div className="flex items-center gap-5 min-w-0">
          <span
            className="w-[76px] h-[76px] bg-[#FFC83D] text-[#14110A] grid place-items-center shrink-0"
            aria-hidden="true"
          >
            <svg viewBox="0 0 48 48" className="w-11 h-11" fill="none" stroke="currentColor" strokeWidth="3.2">
              {/* Serra + sol: marca simples do Jalapão */}
              <circle cx="31" cy="15" r="6" />
              <path d="M4 40 L17 20 L25 31 L31 24 L44 40 Z" strokeLinejoin="round" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-bold uppercase tracking-[0.32em] text-[#FFC83D]">
              Jalapão Monitor <span className="text-[#8B8A86]">·</span> {t.territoryName} · Tocantins
            </p>
            <p className="text-[52px] leading-none font-extrabold uppercase tracking-[0.04em] text-[#F4F1EA]">
              {title}
            </p>
          </div>
        </div>

        {demo && (
          <p className="shrink-0 rounded-lg border-2 border-dashed border-[#FFC83D] px-5 py-3 text-[22px] font-bold text-[#FFC83D]">
            {t.demo}
          </p>
        )}

        <div className="flex items-center gap-8 shrink-0">
          <div role="status" aria-live="polite" className="text-right">
            {syncError ? (
              <p className="inline-flex items-center gap-2 text-[20px] font-semibold text-[#FF8A80]">
                <WifiOff className="w-5 h-5" aria-hidden="true" />
                {lastUpdate ? interpolate(t.offlineSince, { time: fmtTimeBRT(lastUpdate) }) : t.offline}
              </p>
            ) : (
              <p className="inline-flex items-center gap-2.5 text-[20px] font-semibold text-[#34D399]">
                <span
                  className="w-3 h-3 rounded-full bg-[#34D399] motion-safe:animate-pulse"
                  aria-hidden="true"
                />
                {realtimeConnected ? t.live : interpolate(t.refresh, { seconds: pollIntervalSeconds })}
              </p>
            )}
            <p className="text-[18px] text-[#8B8A86] tabular-nums">
              {lastUpdate ? interpolate(t.updated, { time: fmtTimeBRT(lastUpdate) }) : t.syncing}
            </p>
            <p className="text-[18px] font-semibold text-[#BDBAB4] capitalize">{dayLabelBRT(clockNow, atrativosLocale(lang))}</p>
          </div>
          <ClockFlaps time={fmtTimeBRT(clockNow)} />
        </div>
      </div>
    </header>
  );
}

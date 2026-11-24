'use client';

import { Compass, Radio, WifiOff } from 'lucide-react';
import { dayLabelBRT, fmtTimeBRT } from '@/lib/tz';

interface TvHeaderProps {
  mode: 'territory' | 'place';
  clockNow: Date;
  lastUpdate: Date | null;
  realtimeConnected: boolean;
  syncError: boolean;
  pollIntervalSeconds: number;
}

export function TvHeader({
  mode,
  clockNow,
  lastUpdate,
  realtimeConnected,
  syncError,
  pollIntervalSeconds,
}: TvHeaderProps) {
  const modeLabel =
    mode === 'place'
      ? 'Telão no atrativo · Kiosk'
      : 'Telão territorial · Bilheteria';

  return (
    <header className="w-full border-b border-[#2E2723] bg-[#13100E]">
      <div className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Marca e modo */}
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-11 h-11 rounded-xl bg-[#241B16] border border-[#E8925C]/40 text-[#E8925C] flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <Compass className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#FAF6F3] leading-none">
                Jalapão Monitor
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#1E1A17] border border-[#3B322C] text-xs font-semibold uppercase tracking-wider text-[#E8925C]">
                {modeLabel}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#CFC3BC] mt-1">
              <span className="sm:hidden">Capacidade e fluxo · horário oficial BRT</span>
              <span className="hidden sm:inline">
                Capacidade de carga e fluxo em tempo real · horário oficial de Brasília (BRT)
              </span>
            </p>
          </div>
        </div>

        {/* Estado de sincronização + Relógio BRT */}
        <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6 shrink-0">
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold tabular-nums ${
              syncError
                ? 'bg-[#331414] border-[#F87171]/50 text-[#FCA5A5]'
                : 'bg-[#13291B] border-[#4ADE80]/35 text-[#86EFAC]'
            }`}
          >
            {syncError ? (
              <>
                <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Offline · última coleta {fmtTimeBRT(lastUpdate)} BRT
                </span>
              </>
            ) : (
              <>
                <span
                  className="w-2.5 h-2.5 rounded-full bg-[#4ADE80] shrink-0 motion-safe:animate-pulse motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <Radio className="w-3.5 h-3.5 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span>
                  {realtimeConnected
                    ? `Ao vivo · ${pollIntervalSeconds}s`
                    : `Auto ${pollIntervalSeconds}s`}
                  {lastUpdate ? ` · ${fmtTimeBRT(lastUpdate)}` : ''}
                </span>
              </>
            )}
          </div>

          <div className="text-right tabular-nums leading-none">
            <div className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#FAF6F3]">
              {fmtTimeBRT(clockNow)}
              <span className="ml-1.5 text-sm sm:text-base font-semibold text-[#A89990]">
                BRT
              </span>
            </div>
            <div className="text-xs sm:text-sm font-medium text-[#CFC3BC] mt-1 capitalize">
              {dayLabelBRT(clockNow)}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

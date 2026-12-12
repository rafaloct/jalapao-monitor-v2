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
  const modeLabel = mode === 'place' ? 'Agora neste atrativo' : 'Território do Jalapão agora';

  return (
    <header className="w-full shrink-0 border-b border-[#2E2723] bg-[#13100E]">
      <div className="w-full px-8 py-4 flex items-center justify-between gap-6">
        {/* Marca e modo */}
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-14 h-14 rounded-2xl bg-[#241B16] border border-[#E8925C]/40 text-[#E8925C] flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <Compass className="w-8 h-8" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-3xl font-bold tracking-tight text-[#FAF6F3] leading-none">
              {modeLabel}
            </p>
            <p className="text-lg text-[#CFC3BC] mt-1.5">
              Jalapão Monitor · lotação ao vivo · horário de Brasília
            </p>
          </div>
        </div>

        {/* Estado de sincronização + Relógio BRT */}
        <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6 shrink-0">
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-lg font-semibold tabular-nums ${
              syncError
                ? 'bg-[#331414] border-[#F87171]/50 text-[#FCA5A5]'
                : 'bg-[#13291B] border-[#4ADE80]/35 text-[#86EFAC]'
            }`}
          >
            {syncError ? (
              <>
                <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Sem conexão · dados de {fmtTimeBRT(lastUpdate)}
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
                  {realtimeConnected ? 'Ao vivo' : `Atualiza a cada ${pollIntervalSeconds}s`}
                  {lastUpdate ? ` · ${fmtTimeBRT(lastUpdate)}` : ''}
                </span>
              </>
            )}
          </div>

          <div className="text-right tabular-nums leading-none">
            <div className="font-display text-5xl font-bold tracking-tight text-[#FAF6F3]">
              {fmtTimeBRT(clockNow)}
            </div>
            <div className="text-lg font-medium text-[#CFC3BC] mt-1.5 capitalize">
              {dayLabelBRT(clockNow)}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

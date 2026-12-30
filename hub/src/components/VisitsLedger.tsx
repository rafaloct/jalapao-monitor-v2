'use client';

import { useState } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import type {
  ManualAdjustmentEvent,
  PlaceType,
  PlaceVisit,
  PlaceWithStats,
  Reservation,
} from '@/lib/types';
import {
  MANUAL_ADJUSTMENT_REASON_LABELS,
  MANUAL_ADJUSTMENT_TYPE_LABELS,
  PLACE_TYPE_CONFIG,
} from '@/lib/types';
import { parsePbDate, toPublicGroupCode } from '@/lib/places-service';
import { pessoasLabel } from '@/lib/glossario';
import {
  isLowCapacityAttraction,
  publicRecordId,
  publicTimeBucketBRT,
} from '@/lib/ephemeral-code';
import { fmtTimeBRT } from '@/lib/tz';
import { PlaceIcon } from './PlaceIcon';

export interface ActiveRow {
  id: string;
  place: PlaceWithStats;
  paxQty: number;
  arrivalTime: Date;
  label: string | null;
  isReservation: boolean;
}

interface VisitsLedgerProps {
  activeRows: ActiveRow[];
  places: PlaceWithStats[];
  historyDate: string;
  onHistoryDateChange: (date: string) => void;
  historyVisits: PlaceVisit[];
  historyReservations: Reservation[];
  manualAdjustments?: ManualAdjustmentEvent[];
  /** Visitas encerradas como estimado (ajuste saida_nao_registrada). */
  estimatedVisitIds?: ReadonlySet<string>;
}

/** Duração com a marca de estimada: presumida não se lê como medida. */
function fmtDur(min: number, estimated: boolean): string {
  return estimated ? `~${min} min (estimada)` : `${min} min`;
}

/** Permanência no recurso: entry_time (banho) quando disponível, senão arrival_time. */
function visitDurationMin(v: PlaceVisit): number | null {
  if (!v.exit_time) return null;
  const start = parsePbDate(v.entry_time || v.arrival_time).getTime();
  const end = parsePbDate(v.exit_time).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / 60000);
}

function fmtTime(s: string | null | undefined): string {
  return fmtTimeBRT(parsePbDate(s));
}

function fmtActiveTime(date: Date, capacityLimit: number | null | undefined): string {
  return isLowCapacityAttraction(capacityLimit) ? publicTimeBucketBRT(date) : fmtTimeBRT(date);
}

/** PRIV-01: em atrativos de baixa capacidade, a camada pública mostra a janela de 30 min, nunca o timestamp exato. */
function fmtPublicTime(s: string | null | undefined, lowCapacity: boolean): string {
  const d = parsePbDate(s);
  return lowCapacity ? publicTimeBucketBRT(d) : fmtTimeBRT(d);
}

function visitStatusMeta(status: PlaceVisit['status']) {
  if (status === 'visiting') {
    return { label: 'Ativo', cls: 'bg-jalapao-cardWater text-jalapao-secondaryDeep' };
  }
  if (status === 'queued') {
    return { label: 'Na fila', cls: 'bg-jalapao-warnBg text-jalapao-warn' };
  }
  return { label: 'Concluído', cls: 'bg-jalapao-terra text-jalapao-textMuted' };
}

function reservationStatusMeta(status: Reservation['status']) {
  const map: Record<Reservation['status'], { label: string; cls: string }> = {
    reserva: { label: 'Reservado', cls: 'bg-jalapao-infoBg text-jalapao-info' },
    no_local: { label: 'No local', cls: 'bg-jalapao-cardWater text-jalapao-secondaryDeep' },
    concluida: { label: 'Concluído', cls: 'bg-jalapao-terra text-jalapao-textMuted' },
    cancelada: { label: 'Cancelado', cls: 'bg-jalapao-dangerBg text-jalapao-danger' },
  };
  return map[status] ?? { label: status, cls: 'bg-jalapao-terra text-jalapao-textMuted' };
}

function occColorClass(ratio: number | null) {
  if (ratio === null) return 'text-jalapao-textMuted';
  if (ratio >= 1.0) return 'text-jalapao-danger';
  if (ratio >= 0.7) return 'text-jalapao-warn';
  return 'text-jalapao-ok';
}

export function VisitsLedger({
  activeRows,
  places,
  historyDate,
  onHistoryDateChange,
  historyVisits,
  historyReservations,
  manualAdjustments = [],
  estimatedVisitIds = new Set<string>(),
}: VisitsLedgerProps) {
  // Visitas legadas do fervedouro chegam convertidas como `legacy_<id>`;
  // o ajuste aponta para o id original.
  const isEstimatedVisit = (v: PlaceVisit) =>
    estimatedVisitIds.has(v.id) || estimatedVisitIds.has(v.id.replace(/^legacy_/, ''));
  const [tab, setTab] = useState<'active' | 'history' | 'audit'>(
    activeRows.length > 0 ? 'active' : 'history',
  );

  const totalHistory = historyVisits.length + historyReservations.length;

  function handleExportDayCsv() {
    const visitRows = historyVisits.map((v) => {
      const p = places.find((pl) => pl.id === v.place_id);
      const durMin = visitDurationMin(v);
      const dur = durMin !== null ? String(durMin) : '';
      const groupCode = toPublicGroupCode(v.group_name, v.id) ?? '';
      const lowCap = isLowCapacityAttraction(p?.capacity_total);
      return [
        fmtPublicTime(v.arrival_time, lowCap),
        `"${(p?.name ?? v.place_id).replace(/"/g, '""')}"`,
        p?.type ?? '',
        `"${groupCode.replace(/"/g, '""')}"`,
        v.pax_qty,
        v.exit_time ? fmtPublicTime(v.exit_time, lowCap) : '',
        dur,
        v.status,
        publicRecordId(v.id),
        isEstimatedVisit(v) ? 'sim' : '',
      ].join(',');
    });
    const resRows = historyReservations.map((r) => {
      const p = places.find((pl) => pl.id === r.place_id);
      const arrival = r.arrival_time ?? r.scheduled_time;
      const dur =
        r.arrival_time && r.exit_time
          ? Math.floor((parsePbDate(r.exit_time).getTime() - parsePbDate(r.arrival_time).getTime()) / 60000)
          : '';
      const groupCode = toPublicGroupCode(r.guest_name, r.id) ?? '';
      const lowCap = isLowCapacityAttraction(p?.capacity_total);
      return [
        fmtPublicTime(arrival, lowCap),
        `"${(p?.name ?? r.place_id).replace(/"/g, '""')}"`,
        p?.type ?? '',
        `"${groupCode.replace(/"/g, '""')}"`,
        r.pax_qty,
        r.exit_time ? fmtPublicTime(r.exit_time, lowCap) : '',
        dur,
        r.status,
        publicRecordId(r.id),
        r.is_estimated ? 'sim' : '',
      ].join(',');
    });
    const csv = [
      'Entrada_BRT,Local,Tipo,Codigo_Grupo,Visitantes,Saida_BRT,Duracao_min,Status,Public_Id,Saida_Estimada',
      ...visitRows,
      ...resRows,
    ].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jalapao_registros_${historyDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportAuditCsv() {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = manualAdjustments.map((adj) =>
      [
        fmtTime(adj.occurred_at),
        esc(adj.place_name),
        adj.adjustment_type,
        adj.target_group_code ?? '',
        adj.previous_value,
        adj.new_value,
        adj.delta,
        adj.reason_category,
        esc(adj.reason),
        esc(adj.actor_id),
        adj.actor_role,
        esc(adj.device_id),
        adj.idempotency_key,
      ].join(','),
    );
    const csv = [
      'Hora_BRT,Atrativo,Tipo_Ajuste,Codigo_Grupo,Valor_Anterior,Novo_Valor,Delta,Categoria_Motivo,Motivo,Ator,Papel,Dispositivo,Idempotency_Key',
      ...rows,
    ].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jalapao_ajustes_auditados_${historyDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section id="registros" aria-labelledby="titulo-registros" className="panel p-5 space-y-4 scroll-mt-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-jalapao-border pb-4">
        <div>
          <h2 id="titulo-registros" className="font-display text-xl font-bold text-jalapao-text">
            Registros operacionais
          </h2>
          <p className="text-sm text-jalapao-textMuted mt-0.5">
            Grupos presentes agora nos atrativos e histórico diário em horário de Brasília (BRT).
          </p>
        </div>

        <div
          className="grid grid-cols-1 sm:inline-flex gap-2 w-full sm:w-auto"
          role="tablist"
          aria-label="Modo de visualização dos registros"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'active'}
            onClick={() => setTab('active')}
            className={`min-h-[44px] px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap transition-colors ${
              tab === 'active'
                ? 'bg-jalapao-text text-white border-jalapao-text'
                : 'bg-jalapao-surface text-jalapao-textMuted border-jalapao-border hover:bg-jalapao-terra'
            }`}
          >
            Ativos agora ({activeRows.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className={`min-h-[44px] px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap transition-colors ${
              tab === 'history'
                ? 'bg-jalapao-text text-white border-jalapao-text'
                : 'bg-jalapao-surface text-jalapao-textMuted border-jalapao-border hover:bg-jalapao-terra'
            }`}
          >
            Histórico ({totalHistory})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'audit'}
            onClick={() => setTab('audit')}
            className={`min-h-[44px] px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap transition-colors ${
              tab === 'audit'
                ? 'bg-jalapao-secondaryDeep text-white border-jalapao-secondaryDeep'
                : 'bg-jalapao-surface text-jalapao-textMuted border-jalapao-border hover:bg-jalapao-terra'
            }`}
          >
            Ajustes auditados ({manualAdjustments.length})
          </button>
        </div>
      </div>

      {tab === 'active' ? (
        activeRows.length === 0 ? (
          <p className="text-sm text-jalapao-textMuted py-8 text-center rounded-lg bg-jalapao-ground border border-dashed border-jalapao-border">
            Nenhuma visita ativa registrada no momento.
          </p>
        ) : (
          <>
            {/* Mobile cards (< md): zero clipping horizontal */}
            <ul className="space-y-2.5 md:hidden">
              {activeRows.map((row) => {
                const elapsedMin = Math.max(0, Math.floor((Date.now() - row.arrivalTime.getTime()) / 60000));
                const meta = PLACE_TYPE_CONFIG[row.place.type as PlaceType];
                return (
                  <li
                    key={row.id}
                    className="rounded-lg border border-jalapao-border bg-jalapao-ground/60 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-jalapao-text truncate">
                          {row.place.name}
                        </p>
                        <p className="text-xs text-jalapao-textMuted flex items-center gap-1 mt-0.5">
                          <PlaceIcon type={row.place.type} className="w-3.5 h-3.5" />
                          <span>{meta?.singular ?? row.place.type}</span>
                          {row.label && <span>· {row.label}</span>}
                        </p>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded bg-jalapao-surface border border-jalapao-border text-xs font-bold text-jalapao-primaryDeep tabular-nums">
                        {pessoasLabel(row.paxQty)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-jalapao-textMuted pt-1.5 border-t border-jalapao-border/70 tabular-nums">
                      <span>Entrada {fmtActiveTime(row.arrivalTime, row.place.capacity_total)}</span>
                      <span className={elapsedMin > 60 ? 'font-bold text-jalapao-danger' : 'font-semibold text-jalapao-text'}>
                        {elapsedMin} min ativo
                      </span>
                      <span className={`font-bold ${occColorClass(row.place.occupancyRatio)}`}>
                        {row.place.currentOccupancy}/{row.place.capacity_total}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-jalapao-border text-jalapao-textMuted text-xs font-semibold">
                    <th className="text-left py-2.5 pr-4">Atrativo</th>
                    <th className="text-left py-2.5 pr-4">Tipo</th>
                    <th className="text-left py-2.5 pr-4">Grupo</th>
                    <th className="text-right py-2.5 pr-4">Pax</th>
                    <th className="text-right py-2.5 pr-4">Entrada (BRT)</th>
                    <th className="text-right py-2.5 pr-4">Tempo ativo</th>
                    <th className="text-right py-2.5">Lotação local</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRows.map((row) => {
                    const elapsedMin = Math.max(0, Math.floor((Date.now() - row.arrivalTime.getTime()) / 60000));
                    const meta = PLACE_TYPE_CONFIG[row.place.type as PlaceType];
                    return (
                      <tr
                        key={row.id}
                        className="border-b border-jalapao-border/60 last:border-b-0 hover:bg-jalapao-ground/80"
                      >
                        <td className="py-2.5 pr-4 font-semibold text-jalapao-text">
                          {row.place.name}
                        </td>
                        <td className="py-2.5 pr-4 text-jalapao-textMuted">
                          <span className="inline-flex items-center gap-1.5">
                            <PlaceIcon type={row.place.type} className="w-3.5 h-3.5 text-jalapao-secondaryDeep" />
                            <span>{meta?.singular ?? row.place.type}</span>
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-jalapao-textMuted">
                          {row.label ? (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                                row.isReservation
                                  ? 'bg-jalapao-terra text-jalapao-primaryDeep'
                                  : 'bg-jalapao-cardWater text-jalapao-secondaryDeep'
                              }`}
                            >
                              {row.label}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-bold text-jalapao-text">
                          {row.paxQty}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-jalapao-textMuted">
                          {fmtActiveTime(row.arrivalTime, row.place.capacity_total)}
                        </td>
                        <td className="py-2.5 pr-4 text-right">
                          <span
                            className={`font-semibold ${
                              elapsedMin > 60 ? 'text-jalapao-danger' : 'text-jalapao-text'
                            }`}
                          >
                            {elapsedMin} min
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <span className={`font-bold ${occColorClass(row.place.occupancyRatio)}`}>
                            {row.place.currentOccupancy}/{row.place.capacity_total}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : tab === 'history' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-jalapao-textMuted tabular-nums">
              {totalHistory} {totalHistory === 1 ? 'registro' : 'registros'} em {historyDate}
              {historyReservations.length > 0
                ? ` (${historyReservations.length} ${historyReservations.length === 1 ? 'reserva' : 'reservas'})`
                : ''}
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="sr-only" htmlFor="data-historico">
                Data do histórico
              </label>
              <input
                id="data-historico"
                type="date"
                value={historyDate}
                onChange={(e) => onHistoryDateChange(e.target.value)}
                className="min-h-[44px] text-sm border border-jalapao-borderStrong rounded-lg px-3 py-2 text-jalapao-text bg-jalapao-surface"
              />
              <button
                type="button"
                onClick={handleExportDayCsv}
                disabled={totalHistory === 0}
                className="btn-secondary"
              >
                <Download className="w-4 h-4 text-jalapao-secondaryDeep" aria-hidden="true" />
                <span>Baixar dia (CSV)</span>
              </button>
            </div>
          </div>

          {totalHistory === 0 ? (
            <p className="text-sm text-jalapao-textMuted py-8 text-center rounded-lg bg-jalapao-ground border border-dashed border-jalapao-border">
              Nenhum registro encontrado em {historyDate}.
            </p>
          ) : (
            <>
              {/* Mobile history cards (< md) */}
              <ul className="space-y-2.5 md:hidden">
                {historyVisits.map((v) => {
                  const p = places.find((pl) => pl.id === v.place_id);
                  const badge = visitStatusMeta(v.status);
                  const lowCap = isLowCapacityAttraction(p?.capacity_total);
                  const dur = visitDurationMin(v);
                  return (
                    <li
                      key={`m-pv-${v.id}`}
                      className="rounded-lg border border-jalapao-border bg-jalapao-ground/60 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-sm text-jalapao-text truncate">
                          {p?.name ?? v.place_id}
                        </span>
                        <span className={`shrink-0 px-2 py-0.5 rounded text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-jalapao-textMuted tabular-nums">
                        <span>
                          {fmtPublicTime(v.arrival_time, lowCap)} → {fmtPublicTime(v.exit_time, lowCap)}
                          {dur !== null ? ` (${fmtDur(dur, isEstimatedVisit(v))})` : ''}
                        </span>
                        <span className="font-bold text-jalapao-text">{pessoasLabel(v.pax_qty)}</span>
                      </div>
                    </li>
                  );
                })}
                {historyReservations.map((r) => {
                  const p = places.find((pl) => pl.id === r.place_id);
                  const badge = reservationStatusMeta(r.status);
                  const lowCap = isLowCapacityAttraction(p?.capacity_total);
                  const arrival = r.arrival_time ?? r.scheduled_time;
                  return (
                    <li
                      key={`m-res-${r.id}`}
                      className="rounded-lg border border-jalapao-border bg-jalapao-terra/35 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-sm text-jalapao-text truncate">
                          {p?.name ?? r.place_id} · {toPublicGroupCode(r.guest_name, r.id) ?? 'Reserva'}
                        </span>
                        <span className={`shrink-0 px-2 py-0.5 rounded text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-jalapao-textMuted tabular-nums">
                        <span>
                          {fmtPublicTime(arrival, lowCap)} → {fmtPublicTime(r.exit_time, lowCap)}
                          {r.is_estimated && r.exit_time ? ' (estimada)' : ''}
                        </span>
                        <span className="font-bold text-jalapao-text">{pessoasLabel(r.pax_qty)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop history table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-jalapao-border text-jalapao-textMuted text-xs font-semibold">
                      <th className="text-left py-2.5 pr-3">Entrada</th>
                      <th className="text-left py-2.5 pr-3">Atrativo</th>
                      <th className="text-left py-2.5 pr-3">Tipo</th>
                      <th className="text-left py-2.5 pr-3">Grupo / Origem</th>
                      <th className="text-right py-2.5 pr-3">Pax</th>
                      <th className="text-right py-2.5 pr-3">Saída</th>
                      <th className="text-right py-2.5 pr-3">Duração</th>
                      <th className="text-right py-2.5">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyVisits.map((v) => {
                      const p = places.find((pl) => pl.id === v.place_id);
                      const meta = p ? PLACE_TYPE_CONFIG[p.type as PlaceType] : null;
                      const badge = visitStatusMeta(v.status);
                      const lowCap = isLowCapacityAttraction(p?.capacity_total);
                      const dur = visitDurationMin(v);
                      return (
                        <tr
                          key={`pv-${v.id}`}
                          className="border-b border-jalapao-border/60 last:border-b-0 hover:bg-jalapao-ground/80"
                        >
                          <td className="py-2 pr-3 text-jalapao-textMuted">{fmtPublicTime(v.arrival_time, lowCap)}</td>
                          <td className="py-2 pr-3 font-medium text-jalapao-text">{p?.name ?? v.place_id}</td>
                          <td className="py-2 pr-3 text-jalapao-textMuted">
                            {meta ? meta.singular : '—'}
                          </td>
                          <td className="py-2 pr-3 text-xs text-jalapao-textMuted">
                            {toPublicGroupCode(v.group_name, v.id) ?? '—'}
                            {v.origin_city ? ` · ${v.origin_city}` : ''}
                          </td>
                          <td className="py-2 pr-3 text-right font-bold text-jalapao-text">{v.pax_qty}</td>
                          <td className="py-2 pr-3 text-right text-jalapao-textMuted">{fmtPublicTime(v.exit_time, lowCap)}</td>
                          <td className="py-2 pr-3 text-right text-jalapao-textMuted">
                            {dur !== null ? fmtDur(dur, isEstimatedVisit(v)) : '—'}
                          </td>
                          <td className="py-2 text-right">
                            <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {historyReservations.map((r) => {
                      const p = places.find((pl) => pl.id === r.place_id);
                      const meta = p ? PLACE_TYPE_CONFIG[p.type as PlaceType] : null;
                      const badge = reservationStatusMeta(r.status);
                      const lowCap = isLowCapacityAttraction(p?.capacity_total);
                      const arrival = r.arrival_time ?? r.scheduled_time;
                      const dur =
                        r.arrival_time && r.exit_time
                          ? Math.floor((parsePbDate(r.exit_time).getTime() - parsePbDate(r.arrival_time).getTime()) / 60000)
                          : null;
                      return (
                        <tr
                          key={`res-${r.id}`}
                          className="border-b border-jalapao-border/60 last:border-b-0 hover:bg-jalapao-ground/80 bg-jalapao-terra/25"
                        >
                          <td className="py-2 pr-3 text-jalapao-textMuted">{fmtPublicTime(arrival, lowCap)}</td>
                          <td className="py-2 pr-3 font-medium text-jalapao-text">{p?.name ?? r.place_id}</td>
                          <td className="py-2 pr-3 text-jalapao-textMuted">
                            {meta ? meta.singular : '—'}
                          </td>
                          <td className="py-2 pr-3 text-xs font-medium text-jalapao-primaryDeep">
                            {toPublicGroupCode(r.guest_name, r.id) ?? 'Reserva'}
                            {r.origin_city ? (
                              <span className="font-normal text-jalapao-textMuted"> · {r.origin_city}</span>
                            ) : null}
                          </td>
                          <td className="py-2 pr-3 text-right font-bold text-jalapao-text">{r.pax_qty}</td>
                          <td className="py-2 pr-3 text-right text-jalapao-textMuted">{fmtPublicTime(r.exit_time, lowCap)}</td>
                          <td className="py-2 pr-3 text-right text-jalapao-textMuted">
                            {dur !== null ? fmtDur(dur, r.is_estimated) : '—'}
                          </td>
                          <td className="py-2 text-right">
                            <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-jalapao-textMuted flex items-center gap-1.5 tabular-nums">
              <ShieldCheck className="w-4 h-4 text-jalapao-secondaryDeep shrink-0" aria-hidden="true" />
              <span>
                Trilha imutável (append-only · Dec. 099/2026 art. 4º) em {historyDate}: {manualAdjustments.length}{' '}
                {manualAdjustments.length === 1 ? 'ajuste' : 'ajustes'}
              </span>
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="sr-only" htmlFor="data-auditoria">
                Data dos ajustes auditados
              </label>
              <input
                id="data-auditoria"
                type="date"
                value={historyDate}
                onChange={(e) => onHistoryDateChange(e.target.value)}
                className="min-h-[44px] text-sm border border-jalapao-borderStrong rounded-lg px-3 py-2 text-jalapao-text bg-jalapao-surface"
              />
              <button
                type="button"
                onClick={handleExportAuditCsv}
                disabled={manualAdjustments.length === 0}
                className="btn-secondary"
              >
                <Download className="w-4 h-4 text-jalapao-secondaryDeep" aria-hidden="true" />
                <span>Baixar auditoria (CSV)</span>
              </button>
            </div>
          </div>

          {manualAdjustments.length === 0 ? (
            <p className="text-sm text-jalapao-textMuted py-8 text-center rounded-lg bg-jalapao-ground border border-dashed border-jalapao-border">
              Nenhum ajuste manual de contagem ou capacidade registrado em {historyDate}.
            </p>
          ) : (
            <>
              <ul className="space-y-2.5 md:hidden">
                {manualAdjustments.map((adj) => {
                  const deltaStr = adj.delta > 0 ? `+${adj.delta}` : `${adj.delta}`;
                  return (
                    <li
                      key={`m-adj-${adj.id}`}
                      className="rounded-lg border border-jalapao-border bg-jalapao-ground/60 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-sm text-jalapao-text">
                          {adj.place_name} · {MANUAL_ADJUSTMENT_TYPE_LABELS[adj.adjustment_type] ?? adj.adjustment_type}
                        </span>
                        <span className="shrink-0 px-2 py-0.5 rounded bg-jalapao-cardWater text-jalapao-secondaryDeep text-xs font-bold tabular-nums">
                          {adj.previous_value} → {adj.new_value} ({deltaStr})
                        </span>
                      </div>
                      <p className="text-xs text-jalapao-text">
                        <span className="font-semibold">
                          {MANUAL_ADJUSTMENT_REASON_LABELS[adj.reason_category] ?? adj.reason_category}:
                        </span>{' '}
                        {adj.reason}
                      </p>
                      <div className="flex items-center justify-between text-xs text-jalapao-textMuted pt-1 border-t border-jalapao-border/70 tabular-nums">
                        <span>{fmtTime(adj.occurred_at)} BRT</span>
                        <span>
                          {adj.actor_id} · {adj.device_id}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-jalapao-border text-jalapao-textMuted text-xs font-semibold">
                      <th className="text-left py-2.5 pr-3">Hora (BRT)</th>
                      <th className="text-left py-2.5 pr-3">Atrativo</th>
                      <th className="text-left py-2.5 pr-3">Tipo</th>
                      <th className="text-right py-2.5 pr-3">Alteração</th>
                      <th className="text-left py-2.5 pr-3">Motivo obrigatório</th>
                      <th className="text-left py-2.5">Ator / Dispositivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {manualAdjustments.map((adj) => {
                      const deltaStr = adj.delta > 0 ? `+${adj.delta}` : `${adj.delta}`;
                      return (
                        <tr
                          key={`adj-${adj.id}`}
                          className="border-b border-jalapao-border/60 last:border-b-0 hover:bg-jalapao-ground/80"
                        >
                          <td className="py-2 pr-3 text-jalapao-textMuted">{fmtTime(adj.occurred_at)}</td>
                          <td className="py-2 pr-3 font-medium text-jalapao-text">
                            {adj.place_name}
                            {adj.target_group_code ? (
                              <span className="ml-1.5 text-xs font-semibold text-jalapao-secondaryDeep">
                                ({adj.target_group_code})
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2 pr-3 text-xs text-jalapao-textMuted">
                            {MANUAL_ADJUSTMENT_TYPE_LABELS[adj.adjustment_type] ?? adj.adjustment_type}
                          </td>
                          <td className="py-2 pr-3 text-right font-bold text-jalapao-secondaryDeep whitespace-nowrap">
                            {adj.previous_value} → {adj.new_value} ({deltaStr})
                          </td>
                          <td className="py-2 pr-3 text-xs text-jalapao-text">
                            <span className="font-semibold text-jalapao-primaryDeep">
                              {MANUAL_ADJUSTMENT_REASON_LABELS[adj.reason_category] ?? adj.reason_category}:
                            </span>{' '}
                            {adj.reason}
                          </td>
                          <td className="py-2 text-xs text-jalapao-textMuted">
                            {adj.actor_id} · {adj.device_id}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

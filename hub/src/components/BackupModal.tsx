'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import pb from '@/lib/pb';
import type { Place, PlaceVisit, Reservation } from '@/lib/types';
import type { LegacyVisit } from '@/lib/places-service';
import {
  fetchEstimatedExitVisitIds,
  filterPublicSafePlaces,
  parsePbDate,
  toPublicGroupCode,
} from '@/lib/places-service';
import {
  isLowCapacityAttraction,
  publicRecordId,
  publicTimeBucketBRT,
} from '@/lib/ephemeral-code';
import { dateBRTRange, fmtDateBRT, fmtTimeBRT, todayBRT } from '@/lib/tz';

interface BackupRow {
  data: string;
  hora_entrada: string;
  local: string;
  tipo: string;
  colecao: string;
  grupo: string;
  origem: string;
  pax: number;
  hora_saida: string;
  duracao_min: string;
  status: string;
  public_id: string;
  saida_estimada: string;
}

function toCsv(rows: BackupRow[]): string {
  const header = 'Data,Hora_Entrada,Local,Tipo,Colecao,Grupo,Origem,Pax,Hora_Saida,Duracao_min,Status,Public_Id,Saida_Estimada';
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      r.data,
      r.hora_entrada,
      esc(r.local),
      r.tipo,
      r.colecao,
      esc(r.grupo),
      esc(r.origem),
      r.pax,
      r.hora_saida,
      r.duracao_min,
      r.status,
      r.public_id,
      r.saida_estimada,
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

async function fetchBackupData(startDate: string, endDate: string): Promise<BackupRow[]> {
  const [utcStart] = dateBRTRange(startDate);
  const [, utcEnd] = dateBRTRange(endDate);
  const rangeFilter = (field: string) => `${field} >= "${utcStart}" && ${field} <= "${utcEnd}"`;

  const [placeVisits, reservations, legacyVisits, rawPlaces, estimatedIds] = await Promise.all([
    pb.collection('place_visits').getFullList<PlaceVisit>({ filter: rangeFilter('arrival_time'), sort: 'arrival_time' }).catch(() => [] as PlaceVisit[]),
    pb.collection('reservations').getFullList<Reservation>({ filter: `(${rangeFilter('scheduled_time')}) || (${rangeFilter('arrival_time')})`, sort: 'scheduled_time' }).catch(() => [] as Reservation[]),
    pb.collection('visits').getFullList<LegacyVisit>({ filter: rangeFilter('arrival_time'), sort: 'arrival_time' }).catch(() => [] as LegacyVisit[]),
    pb.collection('places').getFullList<Place>({ filter: 'status = "active"' }).catch(() => [] as Place[]),
    fetchEstimatedExitVisitIds(startDate),
  ]);

  // Segregacao CLPI (AUD-5): nunca expor residencias privadas nem registros comunitarios restritos no CSV publico.
  const places = filterPublicSafePlaces(rawPlaces);
  const placeMap = new Map(places.map((p) => [p.id, p]));
  const rows: BackupRow[] = [];

  for (const v of placeVisits) {
    const p = placeMap.get(v.place_id);
    const arr = parsePbDate(v.arrival_time);
    const ex = parsePbDate(v.exit_time ?? undefined);
    const dur =
      !isNaN(arr.getTime()) && !isNaN(ex.getTime())
        ? String(Math.floor((ex.getTime() - arr.getTime()) / 60000))
        : '';
    // PRIV-01: baixa capacidade (fervedouros ~10 vagas) agrega horários em
    // janelas de 30 min — sem timestamps individuais exatos na camada pública.
    const lowCap = isLowCapacityAttraction(p?.capacity_total);
    rows.push({
      data: fmtDateBRT(arr),
      hora_entrada: lowCap ? publicTimeBucketBRT(arr) : fmtTimeBRT(arr),
      local: p?.name ?? v.place_id,
      tipo: p?.type ?? '',
      colecao: 'place_visits',
      grupo: toPublicGroupCode(v.group_name, v.id) ?? '',
      origem: v.origin_city ?? '',
      pax: v.pax_qty,
      hora_saida: lowCap ? publicTimeBucketBRT(ex) : fmtTimeBRT(ex),
      duracao_min: dur,
      status: v.status,
      public_id: publicRecordId(v.id),
      saida_estimada: estimatedIds.has(v.id) ? 'sim' : '',
    });
  }

  for (const r of reservations) {
    const p = placeMap.get(r.place_id);
    const arr = parsePbDate(r.arrival_time ?? r.scheduled_time);
    const ex = parsePbDate(r.exit_time ?? undefined);
    const dur =
      r.arrival_time && r.exit_time
        ? String(Math.floor((ex.getTime() - arr.getTime()) / 60000))
        : '';
    const lowCap = isLowCapacityAttraction(p?.capacity_total);
    rows.push({
      data: fmtDateBRT(parsePbDate(r.scheduled_time)),
      hora_entrada: lowCap ? publicTimeBucketBRT(arr) : fmtTimeBRT(arr),
      local: p?.name ?? r.place_id,
      tipo: p?.type ?? '',
      colecao: 'reservations',
      grupo: toPublicGroupCode(r.guest_name, r.id) ?? '',
      origem: r.origin_city ?? '',
      pax: r.pax_qty,
      hora_saida: lowCap ? publicTimeBucketBRT(ex) : fmtTimeBRT(ex),
      duracao_min: dur,
      status: r.status,
      public_id: publicRecordId(r.id),
      saida_estimada: r.is_estimated ? 'sim' : '',
    });
  }

  for (const v of legacyVisits) {
    const arr = parsePbDate(v.arrival_time);
    const ex = parsePbDate(v.exit_time ?? undefined);
    const dur =
      v.entry_time && v.exit_time
        ? String(Math.floor((parsePbDate(v.exit_time).getTime() - parsePbDate(v.entry_time).getTime()) / 60000))
        : '';
    const lowCap = isLowCapacityAttraction(v.capacity_limit);
    rows.push({
      data: fmtDateBRT(arr),
      hora_entrada: lowCap ? publicTimeBucketBRT(arr) : fmtTimeBRT(arr),
      local: v.atrativo,
      tipo: 'fervedouro',
      colecao: 'visits',
      grupo: toPublicGroupCode(v.group_name, v.group_id || v.id) ?? '',
      origem: '',
      pax: v.pax_qty,
      hora_saida: lowCap ? publicTimeBucketBRT(ex) : fmtTimeBRT(ex),
      duracao_min: dur,
      status: v.status,
      public_id: publicRecordId(v.id),
      saida_estimada: estimatedIds.has(v.id) ? 'sim' : '',
    });
  }

  rows.sort((a, b) => (a.data + a.hora_entrada).localeCompare(b.data + b.hora_entrada));
  return rows;
}

interface BackupModalProps {
  onClose: () => void;
}

export function BackupModal({ onClose }: BackupModalProps) {
  const today = todayBRT();
  const weekAgo = fmtDateBRT(new Date(Date.now() - 6 * 86400000));
  const [startDate, setStartDate] = useState(weekAgo);
  const [endDate, setEndDate] = useState(today);
  const [loading, setLoading] = useState(false);
  const [rowCount, setRowCount] = useState<number | null>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function handleExport() {
    setLoading(true);
    try {
      const rows = await fetchBackupData(startDate, endDate);
      setRowCount(rows.length);
      const csv = toCsv(rows);
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jalapao_backup_${startDate}_${endDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 bg-jalapao-text/45 flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-backup-titulo"
    >
      <div className="bg-jalapao-surface border border-jalapao-border rounded-xl p-6 max-w-md w-full space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="modal-backup-titulo" className="font-display text-lg font-bold text-jalapao-text">
            Exportar backup consolidado (CSV)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de exportação"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-jalapao-textMuted hover:bg-jalapao-terra"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm text-jalapao-textMuted">
          Consolida as coleções <code className="bg-jalapao-ground px-1.5 py-0.5 rounded text-xs">place_visits</code>,{' '}
          <code className="bg-jalapao-ground px-1.5 py-0.5 rounded text-xs">reservations</code> e{' '}
          <code className="bg-jalapao-ground px-1.5 py-0.5 rounded text-xs">visits</code> no intervalo BRT selecionado.
          Dados comunitários segregados (cartografia social, áudios e TCLEs) permanecem isolados no cofre CLPI/WORM.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="backup-inicio" className="block text-xs font-semibold text-jalapao-textMuted mb-1">
              Data inicial (BRT)
            </label>
            <input
              id="backup-inicio"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[44px] border border-jalapao-borderStrong rounded-lg px-3 py-2 text-sm text-jalapao-text bg-jalapao-surface"
            />
          </div>
          <div>
            <label htmlFor="backup-fim" className="block text-xs font-semibold text-jalapao-textMuted mb-1">
              Data final (BRT)
            </label>
            <input
              id="backup-fim"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[44px] border border-jalapao-borderStrong rounded-lg px-3 py-2 text-sm text-jalapao-text bg-jalapao-surface"
            />
          </div>
        </div>

        {rowCount !== null && !loading && (
          <p className="flex items-center gap-2 text-sm text-jalapao-ok font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{rowCount} registros exportados em UTF-8.</span>
          </p>
        )}

        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={loading || !startDate || !endDate || startDate > endDate}
            className="btn-primary flex-1"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{loading ? 'Exportando...' : 'Baixar CSV'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

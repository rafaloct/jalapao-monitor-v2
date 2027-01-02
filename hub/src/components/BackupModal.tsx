'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import pb from '@/lib/pb';
import type { Place, PlaceVisit, Reservation } from '@/lib/types';
import type { DeviceStatusRecord } from '@/lib/device-status';
import type { LegacyVisit } from '@/lib/places-service';
import { fetchEstimatedExitVisitIds } from '@/lib/places-service';
import {
  buildDailyCoverageRows,
  buildResearchVisitRows,
  coverageToCsv,
  visitsToCsv,
  type DailyCoverageRow,
  type ResearchVisitRow,
} from '@/lib/research-export';
import { dateBRTRange, fmtDateBRT, todayBRT } from '@/lib/tz';

interface BackupBundle {
  visits: ResearchVisitRow[];
  coverage: DailyCoverageRow[];
}

async function fetchBackupBundle(startDate: string, endDate: string): Promise<BackupBundle> {
  const [utcStart] = dateBRTRange(startDate);
  const [, utcEnd] = dateBRTRange(endDate);
  const rangeFilter = (field: string) => `${field} >= "${utcStart}" && ${field} <= "${utcEnd}"`;

  // Registros e cadastro sem rede sobem como erro: um CSV vazio com cara de
  // backup pronto é pior que nenhum. As fontes de apoio podem faltar.
  const [placeVisits, reservations, legacyVisits, rawPlaces, estimatedIds, deviceStatus] = await Promise.all([
    pb.collection('place_visits').getFullList<PlaceVisit>({ filter: rangeFilter('arrival_time'), sort: 'arrival_time' }),
    pb.collection('reservations').getFullList<Reservation>({ filter: `(${rangeFilter('scheduled_time')}) || (${rangeFilter('arrival_time')})`, sort: 'scheduled_time' }),
    pb.collection('visits').getFullList<LegacyVisit>({ filter: rangeFilter('arrival_time'), sort: 'arrival_time' }),
    pb.collection('places').getFullList<Place>({ filter: 'status = "active"' }),
    fetchEstimatedExitVisitIds(startDate),
    pb.collection('device_status').getFullList<DeviceStatusRecord>({ sort: '-updated', batch: 200 }).catch(() => [] as DeviceStatusRecord[]),
  ]);

  return {
    visits: buildResearchVisitRows({
      placeVisits,
      reservations,
      legacyVisits,
      rawPlaces,
      estimatedIds,
      deviceStatus,
    }),
    coverage: buildDailyCoverageRows({
      startDate,
      endDate,
      placeVisits,
      reservations,
      legacyVisits,
      rawPlaces,
      deviceStatus,
    }),
  };
}

function downloadCsvFile(filename: string, csv: string) {
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface BackupModalProps {
  onClose: () => void;
}

export function BackupModal({ onClose }: BackupModalProps) {
  const today = todayBRT();
  const weekAgo = fmtDateBRT(new Date(Date.now() - 6 * 86400000));
  const [startDate, setStartDate] = useState(weekAgo);
  const [endDate, setEndDate] = useState(today);
  const [loading, setLoading] = useState<'visits' | 'coverage' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function handleExportVisits() {
    setLoading('visits');
    setFailed(false);
    setFeedback(null);
    try {
      const { visits } = await fetchBackupBundle(startDate, endDate);
      setFeedback(`${visits.length} registros de visita exportados em UTF-8.`);
      downloadCsvFile(`jalapao_backup_${startDate}_${endDate}.csv`, visitsToCsv(visits));
    } catch {
      setFailed(true);
    } finally {
      setLoading(null);
    }
  }

  async function handleExportCoverage() {
    setLoading('coverage');
    setFailed(false);
    setFeedback(null);
    try {
      const { coverage } = await fetchBackupBundle(startDate, endDate);
      setFeedback(`${coverage.length} linhas de cobertura (posto × dia) exportadas em UTF-8.`);
      downloadCsvFile(`jalapao_cobertura_${startDate}_${endDate}.csv`, coverageToCsv(coverage));
    } catch {
      setFailed(true);
    } finally {
      setLoading(null);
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
          <code className="bg-jalapao-ground px-1.5 py-0.5 rounded text-xs">visits</code> no intervalo BRT selecionado (sem duplicar fervedouros).
          Na planilha de cobertura por posto e dia, <code className="bg-jalapao-ground px-1.5 py-0.5 rounded text-xs">sem_cobertura</code> deixa <code className="bg-jalapao-ground px-1.5 py-0.5 rounded text-xs">Visitantes</code> vazio (lacuna, não zero).
          Registro de local de teste sai com <code className="bg-jalapao-ground px-1.5 py-0.5 rounded text-xs">Sintetico = sim</code>.
          Dados comunitários segregados permanecem isolados no cofre CLPI/WORM.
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

        {failed && loading === null && (
          <p role="alert" className="text-sm text-jalapao-danger font-semibold">
            Não foi possível ler os registros, e nenhum arquivo foi gerado. Confira a conexão e tente de novo.
          </p>
        )}
        {feedback && loading === null && (
          <p className="flex items-center gap-2 text-sm text-jalapao-ok font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExportCoverage}
            disabled={loading !== null || !startDate || !endDate || startDate > endDate}
            className="btn-secondary flex-1 text-xs sm:text-sm"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loading === 'coverage' ? 'Exportando...' : 'Cobertura (CSV)'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportVisits}
            disabled={loading !== null || !startDate || !endDate || startDate > endDate}
            className="btn-primary flex-1 text-xs sm:text-sm"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loading === 'visits' ? 'Exportando...' : 'Visitas (CSV)'}</span>
          </button>
        </div>
        <button type="button" onClick={onClose} className="btn-secondary w-full text-sm">
          Fechar
        </button>
      </div>
    </div>
  );
}

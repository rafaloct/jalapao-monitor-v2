/**
 * Histórico de chegadas para as cenas do telão (origem 7/30 dias, fluxo
 * comparado com ontem e semana passada). Busca só os campos necessários.
 */
import pb from './pb';
import { dateBRTRange, dateBRTStr } from './tz';
import { dropMirroredPlaceVisits, parsePbDate } from './places-service';
import type { ArrivalRecord, OriginShareRecord } from './tv-insights';

export const TV_HISTORY_DAYS = 30;
export const TV_HISTORY_REFRESH_MS = 5 * 60_000;

interface PvRow {
  id: string;
  place_id: string;
  pax_qty: number;
  arrival_time: string;
  origins?: OriginShareRecord[] | null;
}

interface LegacyRow {
  id: string;
  group_id?: string | null;
  atrativo: string;
  pax_qty: number;
  arrival_time: string;
  origins?: OriginShareRecord[] | null;
}

function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/**
 * Chegadas dos últimos `days` dias (BRT), de place_visits e do legado `visits`
 * (fervedouro, identificado pelo nome do atrativo).
 */
export async function fetchArrivalHistory(
  places: ReadonlyArray<{ id: string; name: string }>,
  days = TV_HISTORY_DAYS,
  now = new Date(),
): Promise<ArrivalRecord[]> {
  const [start] = dateBRTRange(dateBRTStr(new Date(now.getTime() - (days - 1) * 86_400_000)));
  const byName = new Map(places.map((p) => [norm(p.name), p.id]));
  const [pv, legacy] = await Promise.all([
    pb
      .collection('place_visits')
      .getFullList<PvRow>({
        filter: `arrival_time >= "${start}"`,
        fields: 'id,place_id,pax_qty,arrival_time,origins',
        sort: 'arrival_time',
      })
      .catch(() => [] as PvRow[]),
    pb
      .collection('visits')
      .getFullList<LegacyRow>({
        filter: `arrival_time >= "${start}" && status != "removido"`,
        fields: 'id,group_id,atrativo,pax_qty,arrival_time,origins',
        sort: 'arrival_time',
      })
      .catch(() => [] as LegacyRow[]),
  ]);
  const out: ArrivalRecord[] = [];
  // Espelho do fervedouro em place_visits não conta duas vezes.
  for (const r of dropMirroredPlaceVisits(pv, legacy)) {
    out.push({
      placeId: r.place_id,
      pax: r.pax_qty || 0,
      arrivalMs: parsePbDate(r.arrival_time).getTime(),
      origins: Array.isArray(r.origins) ? r.origins : null,
    });
  }
  for (const r of legacy) {
    const id = byName.get(norm(r.atrativo ?? ''));
    if (!id) continue;
    out.push({
      placeId: id,
      pax: r.pax_qty || 0,
      arrivalMs: parsePbDate(r.arrival_time).getTime(),
      origins: Array.isArray(r.origins) ? r.origins : null,
    });
  }
  return out.filter((a) => Number.isFinite(a.arrivalMs));
}

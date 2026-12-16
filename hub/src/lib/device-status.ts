/**
 * Estado de cada tablet de posto no /painel (#277).
 *
 * Lê a coleção `device_status` (migration 1797700000), que o app grava no
 * fim de cada ciclo de sync, e traduz em uma linha por tablet com um estado
 * que a coordenação entende. Puro: sem PocketBase, sem relógio implícito.
 *
 * "Visto há" usa o `updated` do servidor, não o relógio do tablet
 * (`reported_at`), que pode estar errado; a diferença entre os dois vira um
 * aviso de relógio.
 */
import { fmtTimeBRT, dayLabelBRT, dateBRTStr } from './tz';

export interface DeviceStatusRecord {
  id: string;
  tablet_id: string;
  app_version?: string;
  build_sha?: string;
  flavor?: string;
  account_kind?: 'nenhuma' | 'posto' | 'gestao' | '';
  posto_label?: string;
  token_valid?: boolean;
  pending_count?: number;
  oldest_pending_at?: string;
  last_sync_ok_at?: string;
  last_error_kind?: 'nenhum' | 'sem_rede' | 'conta' | 'recusado' | 'servidor' | 'outro' | '';
  consecutive_failures?: number;
  reported_at?: string;
  place_id?: string;
  updated: string;
}

export type TabletState = 'calado' | 'sem_conta' | 'erro' | 'pendente' | 'ok';

export interface TabletRow {
  id: string;
  tabletId: string;
  state: TabletState;
  /** Frase curta do estado, em português, para a coluna "Situação". */
  label: string;
  /** Conta: "posto-03", "Sem conta", "Conta de gestão". */
  account: string;
  version: string;
  pendingCount: number;
  /** "há 2 h" para a pendência mais antiga, ou "" sem pendência. */
  oldestPendingAgo: string;
  seenAt: Date | null;
  seenAgo: string;
  /** "Hoje 14:02" / "Seg 14/12 09:10" em BRT. */
  seenLabel: string;
  lastSyncAgo: string;
  /** Diferença do relógio do tablet para o servidor, em minutos, se > 5. */
  clockSkewMin: number | null;
  /** ID do atrativo selecionado no tablet (`device_status.place_id`, ENT-4). */
  placeId: string;
}

/** Sem notícia há mais que isso, o tablet está calado. */
export const SILENT_AFTER_MIN = 30;
/** Pendência mais velha que isso não está só "na fila". */
export const PENDING_STUCK_MIN = 30;
const CLOCK_SKEW_WARN_MIN = 5;

const STATE_ORDER: Record<TabletState, number> = {
  calado: 0,
  sem_conta: 1,
  erro: 2,
  pendente: 3,
  ok: 4,
};

export function parsePbTime(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  return isNaN(d.getTime()) ? null : d;
}

/** "agora", "há 5 min", "há 2 h", "há 3 dias". */
export function agoLabel(from: Date | null, now: Date): string {
  if (!from) return '';
  const min = Math.floor((now.getTime() - from.getTime()) / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} dias`;
}

function seenLabel(d: Date | null, now: Date): string {
  if (!d) return '—';
  const day = dateBRTStr(d) === dateBRTStr(now) ? 'Hoje' : dayLabelBRT(d);
  return `${day} ${fmtTimeBRT(d)}`;
}

function accountText(r: DeviceStatusRecord): string {
  if (r.account_kind === 'posto') return r.posto_label || 'posto';
  if (r.account_kind === 'gestao') return 'Conta de gestão';
  return 'Sem conta';
}

const ERROR_LABEL: Record<string, string> = {
  conta: 'Servidor recusou a conta',
  recusado: 'Servidor recusou registros',
  servidor: 'Servidor com erro',
  outro: 'Erro no envio',
};

/** Estado e frase de um registro, na ordem do que mais pede ação. */
export function tabletState(
  r: DeviceStatusRecord,
  now: Date,
): { state: TabletState; label: string } {
  const seen = parsePbTime(r.updated);
  const silentMin = seen ? (now.getTime() - seen.getTime()) / 60_000 : Infinity;
  if (silentMin > SILENT_AFTER_MIN) {
    return { state: 'calado', label: seen ? `Sem notícia ${agoLabel(seen, now)}` : 'Sem notícia' };
  }

  if (r.account_kind !== 'posto' && r.account_kind !== 'gestao') {
    return { state: 'sem_conta', label: 'Sem conta de posto' };
  }
  if (r.account_kind === 'gestao') {
    return { state: 'sem_conta', label: 'Conta de gestão, não de posto' };
  }
  if (r.token_valid === false) {
    return { state: 'sem_conta', label: 'Conta do posto vencida' };
  }

  const kind = r.last_error_kind || 'nenhum';
  if ((r.consecutive_failures ?? 0) > 0 && ERROR_LABEL[kind]) {
    return { state: 'erro', label: ERROR_LABEL[kind] };
  }

  const pending = r.pending_count ?? 0;
  const oldest = parsePbTime(r.oldest_pending_at);
  if (pending > 0 && oldest && now.getTime() - oldest.getTime() > PENDING_STUCK_MIN * 60_000) {
    const n = pending === 1 ? '1 registro parado' : `${pending} registros parados`;
    return { state: 'pendente', label: `${n} ${agoLabel(oldest, now)}` };
  }

  return { state: 'ok', label: pending > 0 ? 'Enviando' : 'Em dia' };
}

/** Fica com o registro mais recente de cada `tablet_id` (reinstalação gera outro). */
export function latestPerTablet(records: readonly DeviceStatusRecord[]): DeviceStatusRecord[] {
  const byTablet = new Map<string, DeviceStatusRecord>();
  for (const r of records) {
    const key = r.tablet_id.trim();
    if (!key) continue;
    const prev = byTablet.get(key);
    const t = parsePbTime(r.updated)?.getTime() ?? -Infinity;
    const pt = prev ? parsePbTime(prev.updated)?.getTime() ?? -Infinity : -Infinity;
    if (!prev || t > pt) byTablet.set(key, r);
  }
  return Array.from(byTablet.values());
}

export function buildTabletRows(records: readonly DeviceStatusRecord[], now: Date): TabletRow[] {
  return latestPerTablet(records)
    .map((r) => {
      const { state, label } = tabletState(r, now);
      const seen = parsePbTime(r.updated);
      const reported = parsePbTime(r.reported_at);
      const skew =
        seen && reported ? Math.round((reported.getTime() - seen.getTime()) / 60_000) : null;
      const version = [r.app_version, r.build_sha].filter(Boolean).join(' · ');
      return {
        id: r.id,
        tabletId: r.tablet_id,
        state,
        label,
        account: accountText(r),
        version: version || '—',
        pendingCount: r.pending_count ?? 0,
        oldestPendingAgo: (r.pending_count ?? 0) > 0 ? agoLabel(parsePbTime(r.oldest_pending_at), now) : '',
        seenAt: seen,
        seenAgo: agoLabel(seen, now),
        seenLabel: seenLabel(seen, now),
        lastSyncAgo: agoLabel(parsePbTime(r.last_sync_ok_at), now),
        clockSkewMin: skew !== null && Math.abs(skew) > CLOCK_SKEW_WARN_MIN ? skew : null,
        placeId: (r.place_id ?? '').trim(),
      };
    })
    .sort(
      (a, b) =>
        STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
        a.tabletId.localeCompare(b.tabletId, 'pt-BR', { numeric: true }),
    );
}

/** Contagem por estado para o resumo acima da tabela. */
export function summarize(rows: readonly TabletRow[]): Record<TabletState, number> {
  const out: Record<TabletState, number> = { calado: 0, sem_conta: 0, erro: 0, pendente: 0, ok: 0 };
  for (const r of rows) out[r.state]++;
  return out;
}

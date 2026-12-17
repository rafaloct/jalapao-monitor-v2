'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Tablet } from 'lucide-react';
import pb from '@/lib/pb';
import {
  buildTabletRows,
  summarize,
  type DeviceStatusRecord,
  type TabletRow,
  type TabletState,
} from '@/lib/device-status';

const STATE_STYLE: Record<TabletState, string> = {
  calado: 'bg-jalapao-dangerBg text-jalapao-danger',
  sem_conta: 'bg-jalapao-warnBg text-jalapao-warn',
  erro: 'bg-jalapao-dangerBg text-jalapao-danger',
  pendente: 'bg-jalapao-warnBg text-jalapao-warn',
  ok: 'bg-jalapao-okBg text-jalapao-ok',
};

const SUMMARY_LABEL: Record<TabletState, string> = {
  calado: 'sem notícia',
  sem_conta: 'sem conta de posto',
  erro: 'com erro',
  pendente: 'com registros parados',
  ok: 'em dia',
};

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ok'; rows: TabletRow[]; at: Date }
  | { kind: 'error'; message: string };

function errorMessage(e: unknown): string {
  const status = (e as { status?: number })?.status;
  if (status === 404) {
    return 'Este servidor ainda não recebe o estado dos tablets (a atualização do banco não foi aplicada).';
  }
  if (status === 401 || status === 403) return 'Sua conta não tem acesso ao estado dos tablets.';
  return 'Não foi possível carregar o estado dos tablets agora.';
}

/** Aba "Tablets" do painel: uma linha por tablet de posto (#277). */
export function TabletsSection({
  active,
  placeNames,
}: {
  active: boolean;
  placeNames?: ReadonlyMap<string, string>;
}) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  const load = useCallback(async () => {
    setState((s) => (s.kind === 'ok' ? s : { kind: 'loading' }));
    try {
      const records = await pb
        .collection('device_status')
        .getFullList<DeviceStatusRecord>({ sort: '-updated', batch: 200 });
      const now = new Date();
      setState({ kind: 'ok', rows: buildTabletRows(records, now), at: now });
    } catch (e) {
      setState({ kind: 'error', message: errorMessage(e) });
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [active, load]);

  return (
    <section aria-labelledby="tablets-titulo" className="mt-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="tablets-titulo" className="font-display font-bold text-lg text-jalapao-text inline-flex items-center gap-2">
            <Tablet className="w-5 h-5 text-jalapao-secondaryDeep" aria-hidden />
            Tablets dos postos
          </h2>
          <p className="text-xs text-jalapao-textMuted">
            Cada tablet avisa o servidor quando sincroniza. Sem notícia há mais de 30 min, ele aparece no topo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-jalapao-border text-sm text-jalapao-text hover:bg-jalapao-ground"
        >
          <RefreshCw className="w-4 h-4" aria-hidden />
          Atualizar
        </button>
      </div>

      {state.kind === 'loading' && <p className="text-sm text-jalapao-textMuted">Carregando…</p>}

      {state.kind === 'error' && (
        <p role="status" className="text-sm rounded-lg bg-jalapao-warnBg text-jalapao-warn px-3 py-2">
          {state.message}
        </p>
      )}

      {state.kind === 'ok' && state.rows.length === 0 && (
        <p className="text-sm text-jalapao-textMuted">
          Nenhum tablet enviou estado ainda. Os tablets passam a aparecer aqui depois de atualizados para a versão que envia o estado.
        </p>
      )}

      {state.kind === 'ok' && state.rows.length > 0 && (
        <TabletsTable rows={state.rows} placeNames={placeNames} />
      )}
    </section>
  );
}

function TabletsTable({
  rows,
  placeNames,
}: {
  rows: TabletRow[];
  placeNames?: ReadonlyMap<string, string>;
}) {
  const counts = summarize(rows);
  const parts = (Object.keys(counts) as TabletState[])
    .filter((k) => counts[k] > 0)
    .map((k) => `${counts[k]} ${SUMMARY_LABEL[k]}`);

  return (
    <div className="rounded-xl border border-jalapao-border bg-jalapao-surface p-4">
      <p className="text-sm text-jalapao-text mb-3">
        {rows.length} {rows.length === 1 ? 'tablet' : 'tablets'}: {parts.join(', ')}.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b border-jalapao-border text-jalapao-textMuted text-xs font-semibold">
              <th className="text-left py-2.5 pr-4">Tablet</th>
              <th className="text-left py-2.5 pr-4">Situação</th>
              <th className="text-left py-2.5 pr-4">Conta</th>
              <th className="text-right py-2.5 pr-4">Pendentes</th>
              <th className="text-left py-2.5 pr-4">Último aviso (BRT)</th>
              <th className="text-left py-2.5 pr-4">Último envio completo</th>
              <th className="text-left py-2.5">Versão</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const placeLabel = r.placeId ? placeNames?.get(r.placeId) ?? r.placeId : '';
              return (
                <tr key={r.id} className="border-b border-jalapao-border/60 last:border-b-0 align-top">
                  <td className="py-2.5 pr-4 font-semibold text-jalapao-text">
                    {r.tabletId}
                    {placeLabel && (
                      <span className="block text-xs font-normal text-jalapao-textMuted">
                        {placeLabel}
                      </span>
                    )}
                  </td>
                <td className="py-2.5 pr-4">
                  <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${STATE_STYLE[r.state]}`}>
                    {r.label}
                  </span>
                  {r.clockSkewMin !== null && (
                    <span className="block text-xs text-jalapao-textMuted mt-1">
                      Relógio do tablet {r.clockSkewMin > 0 ? 'adiantado' : 'atrasado'} {Math.abs(r.clockSkewMin)} min
                    </span>
                  )}
                </td>
                <td className="py-2.5 pr-4 text-jalapao-textMuted">{r.account}</td>
                <td className="py-2.5 pr-4 text-right">
                  {r.pendingCount}
                  {r.oldestPendingAgo && (
                    <span className="block text-xs text-jalapao-textMuted">mais antigo {r.oldestPendingAgo}</span>
                  )}
                </td>
                <td className="py-2.5 pr-4 text-jalapao-textMuted">
                  {r.seenLabel}
                  {r.seenAgo && <span className="block text-xs">{r.seenAgo}</span>}
                </td>
                <td className="py-2.5 pr-4 text-jalapao-textMuted">{r.lastSyncAgo || '—'}</td>
                <td className="py-2.5 text-jalapao-textMuted">{r.version}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

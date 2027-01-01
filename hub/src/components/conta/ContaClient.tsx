'use client';

/**
 * Conta da estadia do hóspede (FOL-01 inc. 5): extrato itemizado, saldo,
 * pedidos de refeição e encomenda/cancelamento até o cutoff. Consome só
 * `/api/conta` (projeção sanitizada de `lib/conta.ts`) — nenhum dado de
 * outro hóspede chega aqui. O acerto é com o operador no local; esta
 * página não recebe pagamento.
 */

import { useCallback, useEffect, useState } from 'react';
import type { ContaView } from '@/lib/conta';
import { fmtTimeBRT } from '@/lib/tz';
import { AtrativosLanguageToggle, useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { Rich } from '@/components/Rich';
import { formatBRL, formatDayMonth, interpolate } from '@/lib/atrativos-i18n';
import { SITE_I18N, type SiteDictionary } from '@/lib/site-i18n';

type AccountText = SiteDictionary['account'];

const SERVICES = ['breakfast', 'lunch', 'dinner'] as const;

/** Meio de pagamento pelo `method_ref` do folio ("pm_pix", "pix"). */
function methodLabel(t: AccountText, ref: string): string {
  const methods: Record<string, string> = t.methods;
  return methods[ref.replace(/^pm_/, '')] ?? t.methods.outro;
}

function lookup(map: Record<string, string>, key: string | undefined, fallback: string): string {
  return (key && map[key]) || fallback;
}

export default function ContaClient({ token }: { token: string }) {
  const { lang } = useAtrativosLang();
  const t = SITE_I18N[lang].account;
  const brl = (cents: number) => formatBRL(cents, lang);
  const [view, setView] = useState<ContaView | null>(null);
  const [failed, setFailed] = useState(false);
  const [service, setService] = useState('dinner');
  const [covers, setCovers] = useState(1);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  /** Código do erro; o texto sai do dicionário na hora de mostrar. */
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/conta?token=${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setView(null);
        setFailed(true);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setView((await res.json()) as ContaView);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/conta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, ...body }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'failed');
        return;
      }
      setNotes('');
      await load();
    } catch {
      setError('offline');
    } finally {
      setBusy(false);
    }
  }

  const toggle = (
    <div className="mb-4 flex justify-end">
      <AtrativosLanguageToggle />
    </div>
  );

  if (failed && !view) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-10 text-jalapao-text">
        {toggle}
        <h1 className="font-display text-2xl font-bold">{t.title}</h1>
        <p className="mt-3">{t.invalid}</p>
      </main>
    );
  }
  if (!view) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-10 text-jalapao-text">
        {toggle}
        <p>{t.loading}</p>
      </main>
    );
  }

  const maxCovers = view.maxCovers ?? 1;
  const cutoffLabel = fmtTimeBRT(new Date(view.today.cutoffAtIso));

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8 text-jalapao-text">
      {toggle}
      <h1 className="font-display text-2xl font-bold">
        {t.title}{view.roomLabel ? ` · ${view.roomLabel}` : ''}
      </h1>
      <p className="mt-1 text-sm text-jalapao-textMuted">
        <Rich text={t.lead} linkClassName="underline" />
      </p>

      <section className="mt-6">
        <h2 className="font-display text-lg font-semibold">{t.itemsTitle}</h2>
        {view.items.length === 0 ? (
          <p className="mt-2 text-jalapao-textMuted">{t.noItems}</p>
        ) : (
          <ul className="mt-2 divide-y divide-jalapao-border">
            {view.items.map((item, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                <span>
                  <span lang="pt-BR">{item.label}</span>
                  {item.qty > 1 ? ` × ${item.qty}` : ''}
                  {item.subfolioRef ? ` (${item.subfolioRef})` : ''}
                  <span className="block text-xs text-jalapao-textMuted">{formatDayMonth(item.serviceDate, lang)}</span>
                </span>
                <span className="font-semibold">{brl(item.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
        {view.payments.length > 0 && (
          <ul className="mt-2 divide-y divide-jalapao-border">
            {view.payments.map((p, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                <span>{interpolate(t.settlement, { method: methodLabel(t, p.methodLabel) })}</span>
                <span className="font-semibold">− {brl(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 flex items-baseline justify-between border-t border-jalapao-border pt-3 text-lg">
          <span>{t.balance}</span>
          <strong>{brl(view.balanceCents)}</strong>
        </p>
        <p className="mt-1 text-sm text-jalapao-textMuted">
          {t.dispute}
        </p>
        {view.items.length > 0 && <p className="mt-1 text-xs text-jalapao-textMuted">{t.itemsNote}</p>}
      </section>

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold">{t.ordersTitle}</h2>
        {view.orders.length === 0 ? (
          <p className="mt-2 text-jalapao-textMuted">{t.noOrders}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {view.orders.map((order) => (
              <li
                key={order.orderRef}
                className="flex items-center justify-between gap-3 rounded-lg border border-jalapao-border px-3 py-2"
              >
                <span>
                  {lookup(t.services, order.service, t.service)} ·{' '}
                  {interpolate(order.covers === 1 ? t.personOne : t.personMany, { count: order.covers })} ·{' '}
                  {formatDayMonth(order.serviceDate, lang)}
                  {order.itemLabel && <span lang="pt-BR"> · {order.itemLabel}</span>}
                  {order.unitAmountCents != null
                    ? ` · ${interpolate(t.perPerson, { price: brl(order.unitAmountCents) })}`
                    : ''}
                  <span className="block text-xs text-jalapao-textMuted">
                    {lookup(t.states, order.state, t.states.unknown)}
                  </span>
                </span>
                {(order.state === 'placed' || order.state === 'confirmed') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act({ action: 'order.cancel', orderRef: order.orderRef })}
                    className="min-h-[44px] shrink-0 rounded-lg border border-jalapao-border px-3 font-semibold disabled:opacity-50"
                  >
                    {t.cancel}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold">{t.orderTitle}</h2>
        {view.today.orderingOpen ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-jalapao-textMuted">
              {interpolate(t.orderNote, { time: cutoffLabel })}
            </p>
            <label className="block">
              <span className="text-sm font-semibold">{t.service}</span>
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-jalapao-border bg-jalapao-surface px-3"
              >
                {SERVICES.map((value) => (
                  <option key={value} value={value}>
                    {t.services[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{interpolate(t.people, { max: maxCovers })}</span>
              <input
                type="number"
                min={1}
                max={maxCovers}
                value={covers}
                onChange={(e) => setCovers(Math.max(1, Math.min(maxCovers, Number(e.target.value) || 1)))}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-jalapao-border bg-jalapao-surface px-3"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t.notes}</span>
              <input
                type="text"
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.notesPlaceholder}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-jalapao-border bg-jalapao-surface px-3"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act({
                  action: 'order.place',
                  service,
                  covers,
                  notes: notes.trim() || undefined,
                  idempotencyKey: `${service}-${view.today.serviceDate}-${covers}-${notes.trim()}`,
                })
              }
              className="min-h-[44px] w-full rounded-lg bg-jalapao-primary px-4 font-semibold text-white disabled:opacity-50"
            >
              {t.confirm}
            </button>
          </div>
        ) : (
          <p className="mt-2 text-jalapao-textMuted">
            {interpolate(t.closed, { time: cutoffLabel })}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 font-semibold text-jalapao-primaryDeep">
            {lookup(t.errors, error, t.errors.failed)}
          </p>
        )}
      </section>
    </main>
  );
}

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
import { TERMS_PATH } from '@/lib/legal-identity';

const SERVICE_LABEL: Record<string, string> = {
  breakfast: 'Café da manhã',
  lunch: 'Almoço',
  dinner: 'Jantar',
};

const ORDER_STATE_LABEL: Record<string, string> = {
  placed: 'Pedido enviado — aguardando confirmação da cozinha',
  confirmed: 'Confirmado pela cozinha',
  cancelled: 'Cancelado',
  fulfilled: 'Servido — entrou na conta',
};

const ERROR_LABEL: Record<string, string> = {
  ORDER_CUTOFF_PASSED: 'O horário-limite de encomenda de hoje já passou. Fale com a recepção.',
  ORDER_COVERS_EXCEEDED: 'Número de pessoas acima do tamanho da sua estadia.',
  STAY_NOT_IN_HOUSE: 'Sua estadia não está ativa no local. Fale com a recepção.',
  CREDIT_LIMIT_EXCEEDED: 'Limite da conta atingido. Fale com a recepção para acertar parte do saldo.',
  ORDER_ALREADY_FULFILLED: 'Pedido já servido não cancela por aqui — fale com a recepção.',
  not_found: 'Este link não está mais válido. Peça um novo na recepção.',
};

function brl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function ContaClient({ token }: { token: string }) {
  const [view, setView] = useState<ContaView | null>(null);
  const [failed, setFailed] = useState(false);
  const [service, setService] = useState('dinner');
  const [covers, setCovers] = useState(1);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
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
        setError(ERROR_LABEL[data.error ?? ''] ?? 'Não foi possível concluir. Tente de novo.');
        return;
      }
      setNotes('');
      await load();
    } catch {
      setError('Sem conexão agora. Tente de novo ou fale com a recepção.');
    } finally {
      setBusy(false);
    }
  }

  if (failed && !view) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-10 text-jalapao-text">
        <h1 className="font-display text-2xl font-bold">Sua conta</h1>
        <p className="mt-3">
          Este link não está mais válido ou a conta já foi encerrada. O acerto continua sendo feito
          direto com a recepção — peça o extrato no local.
        </p>
      </main>
    );
  }
  if (!view) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-10 text-jalapao-text">
        <p>Carregando sua conta…</p>
      </main>
    );
  }

  const maxCovers = view.maxCovers ?? 1;
  const cutoffLabel = fmtTimeBRT(new Date(view.today.cutoffAtIso));

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8 text-jalapao-text">
      <h1 className="font-display text-2xl font-bold">
        Sua conta{view.roomLabel ? ` · ${view.roomLabel}` : ''}
      </h1>
      <p className="mt-1 text-sm text-jalapao-textMuted">
        Quem vende e presta é o local onde você está hospedado; esta página só mostra os lançamentos
        da sua estadia. O acerto é na recepção. Veja os{' '}
        <a className="underline" href={TERMS_PATH}>
          Termos de uso
        </a>
        .
      </p>

      <section className="mt-6">
        <h2 className="font-display text-lg font-semibold">Itens lançados</h2>
        {view.items.length === 0 ? (
          <p className="mt-2 text-jalapao-textMuted">Nenhum item lançado ainda.</p>
        ) : (
          <ul className="mt-2 divide-y divide-jalapao-border">
            {view.items.map((item, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                <span>
                  {item.label}
                  {item.qty > 1 ? ` × ${item.qty}` : ''}
                  {item.subfolioRef ? ` (${item.subfolioRef})` : ''}
                  <span className="block text-xs text-jalapao-textMuted">{item.serviceDate}</span>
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
                <span>Acerto ({p.methodLabel})</span>
                <span className="font-semibold">− {brl(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 flex items-baseline justify-between border-t border-jalapao-border pt-3 text-lg">
          <span>Saldo a acertar</span>
          <strong>{brl(view.balanceCents)}</strong>
        </p>
        <p className="mt-1 text-sm text-jalapao-textMuted">
          Item que você não reconhece? Fale com a recepção antes do acerto — lançamento errado é
          corrigido na conta.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold">Refeições encomendadas</h2>
        {view.orders.length === 0 ? (
          <p className="mt-2 text-jalapao-textMuted">Nenhuma encomenda ainda.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {view.orders.map((order) => (
              <li
                key={order.orderRef}
                className="flex items-center justify-between gap-3 rounded-lg border border-jalapao-border px-3 py-2"
              >
                <span>
                  {SERVICE_LABEL[order.service] ?? order.service} · {order.covers}{' '}
                  {order.covers === 1 ? 'pessoa' : 'pessoas'} · {order.serviceDate}
                  {order.itemLabel ? ` · ${order.itemLabel}` : ''}
                  {order.unitAmountCents != null
                    ? ` · ${brl(order.unitAmountCents)} por pessoa`
                    : ''}
                  <span className="block text-xs text-jalapao-textMuted">
                    {ORDER_STATE_LABEL[order.state] ?? order.state}
                  </span>
                </span>
                {(order.state === 'placed' || order.state === 'confirmed') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act({ action: 'order.cancel', orderRef: order.orderRef })}
                    className="min-h-[44px] shrink-0 rounded-lg border border-jalapao-border px-3 font-semibold disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold">Encomendar refeição de hoje</h2>
        {view.today.orderingOpen ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-jalapao-textMuted">
              Confirme até às {cutoffLabel}. Cancelamento sem custo até esse horário, por esta
              página. O valor, quando houver, é o do cardápio do local e entra na conta quando a
              refeição for servida.
            </p>
            <label className="block">
              <span className="text-sm font-semibold">Serviço</span>
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-jalapao-border bg-jalapao-surface px-3"
              >
                {Object.entries(SERVICE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Pessoas (até {maxCovers})</span>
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
              <span className="text-sm font-semibold">Observação (opcional)</span>
              <input
                type="text"
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: 1 vegetariano"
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
              Confirmar encomenda
            </button>
          </div>
        ) : (
          <p className="mt-2 text-jalapao-textMuted">
            A encomenda de hoje encerrou às {cutoffLabel}. Fale com a recepção — o pedido pelo
            operador continua possível.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 font-semibold text-jalapao-primaryDeep">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}

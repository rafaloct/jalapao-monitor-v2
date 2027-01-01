import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { InstitutionalFooter } from '../../components/InstitutionalFooter';
import { ExtratoRepasse } from '../../components/ExtratoRepasse';
import { AUTH_COOKIE } from '../../lib/auth';
import { parseStatement } from '../../lib/extrato-repasse';
import {
  PAY_API_TIMEOUT_MS,
  buildLedgerQuery,
  buildOrdersQuery,
  buildTicketsQuery,
  categoryLabel,
  groupItemsByCategory,
  isValidPlaceKey,
  payApiBaseUrl,
  summarizeOrderItems,
} from '../../lib/pay-api';
import type { OrderItem } from '../../lib/pay-api';
import { canAccessPlace, hasFullAccess } from '../../lib/payments-rbac';
import { fetchWithTimeout, verifySessionWithPB } from '../../lib/payments-proxy';
import { monthToDateBRTRange, todayBRTRange } from '../../lib/tz';

export const dynamic = 'force-dynamic';

const PB_URL = process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090';

/**
 * PAY-7d — painel comercial /pagamentos. Server-rendered: o fetch ao pay-api
 * acontece aqui no servidor (mesma postura de segurança do proxy — RBAC
 * derivado do registro PB fresco, nunca do cookie).
 */

interface OrderRow {
  order_ref: string;
  amount_cents: number;
  method: string;
  status: string;
  module: string;
  created_at: string;
  /** PAY-9 — ausente/vazio em pedidos antigos. */
  items?: OrderItem[];
}

interface LedgerModule {
  count: number;
  gross_cents: number;
  fee_cents: number;
}

interface OauthStatus {
  status?: string;
  mp_user_id?: number | null;
  expires_in_days?: number | null;
  detail?: string;
}

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetchWithTimeout(url, PAY_API_TIMEOUT_MS);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const STATUS_LABEL: Record<string, string> = {
  awaiting: 'aguardando',
  paid: 'pago',
  external_confirmed: 'confirmado ext.',
  cancelled: 'cancelado',
  expired: 'expirado',
  refunded: 'estornado',
};

const STATUS_COLOR: Record<string, string> = {
  paid: 'text-emerald-700',
  external_confirmed: 'text-emerald-700',
  awaiting: 'text-amber-700',
  cancelled: 'text-stone-500',
  expired: 'text-stone-500',
  refunded: 'text-red-700',
};

export default async function PagamentosPage({
  searchParams,
}: {
  searchParams: { place?: string };
}) {
  const cookieStore = cookies();
  const verified = await verifySessionWithPB(cookieStore.get(AUTH_COOKIE)?.value, PB_URL);
  if (!verified) redirect('/login?next=/pagamentos');

  const fullAccess = hasFullAccess(verified.user.role);
  // agente é travado no próprio place; gestor escolhe via ?place=
  const requested = typeof searchParams.place === 'string' ? searchParams.place : undefined;
  const place = fullAccess ? requested || 'triovia_principal' : verified.user.place_id;
  if (!place || !isValidPlaceKey(place) || !canAccessPlace(verified.user, place)) {
    return (
      <>
        <main className="min-h-screen bg-stone-100 p-6">
          <p className="text-red-700 font-medium">
            Sua conta não está vinculada a um local. Fale com a gestão.
          </p>
        </main>
        <InstitutionalFooter variant="compact" showTeam={false} />
      </>
    );
  }

  const [since, until] = todayBRTRange();
  const [monthSince, monthUntil] = monthToDateBRTRange();
  const base = payApiBaseUrl(process.env as Record<string, string | undefined>);

  const [oauthRaw, ordersRaw, ticketsRaw, ledgerRaw, statementRaw] = await Promise.all([
    fetchJson(`${base}/oauth/status/${encodeURIComponent(place)}`),
    fetchJson(`${base}/orders${buildOrdersQuery({ place, limit: 50 })}`),
    fetchJson(`${base}/tickets${buildTicketsQuery({ place, limit: 50 })}`),
    fetchJson(`${base}/orders/ledger${buildLedgerQuery({ place, since, until })}`),
    fetchJson(
      `${base}/orders/statement${buildLedgerQuery({ place, since: monthSince, until: monthUntil })}`,
    ),
  ]);

  const oauth = (oauthRaw ?? {}) as OauthStatus;
  const orders = ((ordersRaw as { items?: OrderRow[] })?.items ?? []) as OrderRow[];
  const tickets = ((ticketsRaw as { items?: unknown[] })?.items ?? []) as unknown[];
  const ledger = (ledgerRaw ?? {}) as {
    by_module?: Record<string, LedgerModule>;
    total_gross_cents?: number;
    fee_cents_total?: number;
    platform_fee_cents_total?: number;
    platform_fee_pending_cents?: number;
    paid_count?: number;
    external_confirmed_count?: number;
    by_category?: Record<string, { qty: number; gross_cents: number }>;
  };
  const byModule = ledger.by_module ?? {};
  const byCategory = groupItemsByCategory(
    Object.entries(ledger.by_category ?? {}).map(([category, v]) => ({
      category,
      qty: v.qty,
      subtotal_cents: v.gross_cents,
    })),
  );
  const platformFeePending = ledger.platform_fee_pending_cents ?? 0;
  const totals = {
    gross_cents: ledger.total_gross_cents ?? 0,
    fee_cents: ledger.fee_cents_total ?? 0,
    count: (ledger.paid_count ?? 0) + (ledger.external_confirmed_count ?? 0),
  };

  const oauthStatus = oauth.status ?? 'desconhecido';
  const expiringSoon =
    typeof oauth.expires_in_days === 'number' && oauth.expires_in_days <= 30 && oauthStatus === 'active';

  return (
    <>
    <main className="min-h-screen bg-stone-100 text-stone-900">
      <div className="mx-auto max-w-5xl px-4 py-6 space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Pagamentos</h1>
            <p className="text-sm text-stone-600">
              {verified.user.name || verified.user.email} · {verified.user.role} · hoje (BRT)
            </p>
          </div>
          <form method="POST" action="/api/auth/logout">
            <LogoutButton />
          </form>
        </header>

        {fullAccess && (
          <form method="GET" className="flex items-end gap-2 rounded-xl border-2 border-stone-900 bg-white p-3">
            <label className="text-xs font-medium text-stone-700">
              Local (place)
              <input
                name="place"
                defaultValue={place}
                className="mt-1 block w-56 rounded-lg border-2 border-stone-300 px-2 py-1.5 text-sm"
              />
            </label>
            <button className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-bold uppercase text-white">
              Trocar
            </button>
          </form>
        )}

        {expiringSoon && (
          <div className="rounded-xl border-2 border-amber-500 bg-amber-50 p-4 text-sm font-medium text-amber-900">
            Token Mercado Pago expira em {oauth.expires_in_days} dia(s) — renovar conexão OAuth do local.
          </div>
        )}

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border-2 border-stone-900 bg-white p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Conta MP</p>
            <p className="mt-1 text-lg font-bold">
              {oauthStatus === 'active' ? 'conectada' : oauthStatus}
            </p>
            {oauth.mp_user_id != null && (
              <p className="text-xs text-stone-500">user {String(oauth.mp_user_id)}</p>
            )}
          </div>
          <div className="rounded-xl border-2 border-stone-900 bg-white p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Receita hoje</p>
            <p className="mt-1 text-lg font-bold">{brl(totals.gross_cents ?? 0)}</p>
            <p className="text-xs text-stone-500">{totals.count ?? 0} cobranças</p>
          </div>
          <div className="rounded-xl border-2 border-stone-900 bg-white p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Taxa gestão</p>
            <p className="mt-1 text-lg font-bold">{brl(totals.fee_cents ?? 0)}</p>
            <p className="text-xs text-stone-500">
              só o split retido pelo MP hoje; taxa completa no extrato
              {platformFeePending > 0 && <> · a reconciliar {brl(platformFeePending)}</>}
            </p>
          </div>
          <div className="rounded-xl border-2 border-stone-900 bg-white p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Tickets emitidos</p>
            <p className="mt-1 text-lg font-bold">{tickets.length}</p>
            <p className="text-xs text-stone-500">com código de verificação</p>
          </div>
        </section>

        <ExtratoRepasse statement={parseStatement(statementRaw)} />

        {Object.keys(byModule).length > 0 && (
          <section className="rounded-xl border-2 border-stone-900 bg-white p-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">Por módulo (hoje)</h2>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {Object.entries(byModule).map(([mod, m]) => (
                <div key={mod} className="rounded-lg bg-stone-100 p-3 text-sm">
                  <p className="font-bold capitalize">{mod}</p>
                  <p className="text-stone-700">
                    {m.count}× · {brl(m.gross_cents)} <span className="text-stone-500">(taxa {brl(m.fee_cents)})</span>
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {byCategory.length > 0 && (
          <section className="rounded-xl border-2 border-stone-900 bg-white p-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
              Ingressos por categoria (hoje)
            </h2>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {byCategory.map((c) => (
                <div key={c.category} className="rounded-lg bg-stone-100 p-3 text-sm">
                  <p className="font-bold">{categoryLabel(c.category)}</p>
                  <p className="text-stone-700">
                    {c.qty}× · {brl(c.gross_cents)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-xl border-2 border-stone-900 bg-white p-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">Cobranças recentes</h2>
          {orders.length === 0 ? (
            <p className="mt-3 text-sm text-stone-500">Nenhuma cobrança registrada neste local ainda.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b-2 border-stone-200 text-left text-xs uppercase text-stone-500">
                    <th className="py-2 pr-3">Ref</th>
                    <th className="py-2 pr-3">Módulo</th>
                    <th className="py-2 pr-3">Método</th>
                    <th className="py-2 pr-3">Itens</th>
                    <th className="py-2 pr-3 text-right">Valor</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.order_ref} className="border-b border-stone-100">
                      <td className="py-2 pr-3 font-mono text-xs">{o.order_ref.slice(0, 18)}…</td>
                      <td className="py-2 pr-3 capitalize">{o.module}</td>
                      <td className="py-2 pr-3">{o.method}</td>
                      <td className="py-2 pr-3 text-xs text-stone-600">
                        {summarizeOrderItems(o.items) || '—'}
                      </td>
                      <td className="py-2 pr-3 text-right font-medium">{brl(o.amount_cents)}</td>
                      <td className={`py-2 pr-3 font-medium ${STATUS_COLOR[o.status] ?? ''}`}>
                        {STATUS_LABEL[o.status] ?? o.status}
                      </td>
                      <td className="py-2 text-xs text-stone-500">
                        {new Date(o.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
    <InstitutionalFooter variant="compact" showTeam={false} />
    </>
  );
}

function LogoutButton() {
  return (
    <button className="rounded-lg border-2 border-stone-900 px-3 py-1.5 text-xs font-bold uppercase hover:bg-stone-900 hover:text-white">
      Sair
    </button>
  );
}

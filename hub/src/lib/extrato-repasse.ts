/**
 * Extrato transparente (#160): formato de GET /orders/statement do pay-api e
 * os textos que o painel mostra. Lib pura — cálculo é do pay-api.
 */
import { fmtDateBRT } from './tz';

export interface StatementPayout {
  state: 'scheduled' | 'overdue' | 'paid_out' | 'cancelled' | 'to_return';
  term_days: number;
  due_at: string | null;
  paid_at: string | null;
  to_return_cents: number;
}

export interface StatementLine {
  order_ref: string;
  created_at: string | null;
  method: string;
  status: string;
  gross_cents: number;
  /** null = o Mercado Pago não informou; nunca exibir como zero. */
  mp_fee_cents: number | null;
  mp_fee_payer: 'atrativo' | 'triovia' | null;
  platform_fee_bps: number;
  platform_fee_cents: number;
  net_cents: number | null;
  payout: StatementPayout | null;
}

export interface Statement {
  rules: { external_bps: number; mp_link_bps: number; payout_term_bps: Record<string, number> };
  totals: {
    count: number;
    gross_cents: number;
    platform_fee_cents: number;
    platform_fee_to_reconcile_cents: number;
    mp_fee_place_cents: number;
    net_cents: number;
    net_unknown_count: number;
    net_unknown_gross_cents: number;
    refunded_count: number;
    refunded_gross_cents: number;
  };
  open_payouts: {
    overdue_count: number;
    overdue_net_cents: number;
    oldest_due_at: string | null;
    scheduled_count: number;
    scheduled_net_cents: number;
    next_due_at: string | null;
    to_return_cents: number;
  };
  lines: StatementLine[];
  truncated: boolean;
}

/** Resposta inesperada (ou pay-api antigo, sem a rota) vira null, não extrato zerado. */
export function parseStatement(raw: unknown): Statement | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<Statement>;
  return s.rules?.payout_term_bps && s.totals && s.open_payouts && Array.isArray(s.lines)
    ? (s as Statement)
    : null;
}

export function pctFromBps(bps: number): string {
  return `${(bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

export function rulesText(rules: Statement['rules']): string {
  const terms = Object.entries(rules.payout_term_bps)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([days, bps]) => `${days} dias ${pctFromBps(bps)}`)
    .join(', ');
  return (
    `Taxa TrioVia sobre o valor bruto: recebimento por fora ${pctFromBps(rules.external_bps)}; ` +
    `conta Mercado Pago do atrativo ${pctFromBps(rules.mp_link_bps)}; ` +
    `checkout TrioVia com repasse em ${terms}.`
  );
}

export function methodLabel(method: string): string {
  if (method === 'external') return 'Por fora';
  if (method === 'mp_link') return 'Conta MP do atrativo';
  if (method === 'triovia_checkout') return 'Checkout TrioVia';
  return method;
}

export function dayBR(iso: string | null): string {
  return (iso && fmtDateBRT(new Date(iso)).split('-').reverse().join('/')) || 'sem data';
}

export function payoutLabel(line: StatementLine): string {
  const p = line.payout;
  if (!p) return line.status === 'refunded' ? 'estornado' : 'direto ao atrativo';
  switch (p.state) {
    case 'paid_out':
      return `repassado em ${dayBR(p.paid_at)}`;
    case 'overdue':
      return `vencido desde ${dayBR(p.due_at)}`;
    case 'scheduled':
      return `previsto para ${dayBR(p.due_at)}`;
    case 'to_return':
      return 'estornado após o repasse';
    case 'cancelled':
      return 'estornado, sem repasse';
  }
}

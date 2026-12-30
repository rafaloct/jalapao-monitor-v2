import {
  dayBR,
  methodLabel,
  payoutLabel,
  pctFromBps,
  rulesText,
  type Statement,
} from '../lib/extrato-repasse';

function brl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Extrato do mês: quanto entrou, o que foi descontado, por quem, e o que falta repassar. */
export function ExtratoRepasse({ statement }: { statement: Statement | null }) {
  if (!statement) {
    return (
      <section className="rounded-xl border-2 border-stone-900 bg-white p-4">
        <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">Extrato do mês</h2>
        <p className="mt-2 text-sm text-amber-800">
          Extrato indisponível agora. Isso não significa que não houve movimento.
        </p>
      </section>
    );
  }
  const { totals: t, open_payouts: open, lines } = statement;
  const cards: [string, string, string][] = [
    ['Bruto', brl(t.gross_cents), `${t.count} cobranças`],
    ['Taxa TrioVia', brl(t.platform_fee_cents), 'mensalidade e tablet não incluídos'],
    ['Tarifa Mercado Pago', brl(t.mp_fee_place_cents), 'só a paga pelo atrativo'],
    [
      'Líquido do atrativo',
      brl(t.net_cents),
      t.net_unknown_count > 0
        ? `fora: ${t.net_unknown_count} cobrança(s), ${brl(t.net_unknown_gross_cents)} brutos, tarifa MP não informada`
        : 'depois das taxas',
    ],
  ];

  return (
    <section className="space-y-3 rounded-xl border-2 border-stone-900 bg-white p-4">
      <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">Extrato do mês</h2>

      {open.overdue_count > 0 && (
        <p className="rounded-lg border-2 border-red-600 bg-red-50 p-3 text-sm font-medium text-red-900">
          Repasse vencido: {brl(open.overdue_net_cents)} em {open.overdue_count} cobrança(s) que a
          TrioVia ainda não repassou.
        </p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        {cards.map(([label, value, note]) => (
          <div key={label} className="rounded-lg bg-stone-100 p-3">
            <p className="text-xs text-stone-600">{label}</p>
            <p className="text-lg font-bold">{value}</p>
            <p className="text-xs text-stone-600">{note}</p>
          </div>
        ))}
      </div>

      <p className="text-sm text-stone-700">
        A repassar no prazo: <strong>{brl(open.scheduled_net_cents)}</strong> (
        {open.scheduled_count} cobrança(s), todos os meses).
        {open.to_return_cents > 0 && (
          <> Estornado depois do repasse, a acertar: {brl(open.to_return_cents)}.</>
        )}
        {t.refunded_count > 0 && (
          <> Estornos no mês: {t.refunded_count}, {brl(t.refunded_gross_cents)}.</>
        )}
      </p>
      <p className="text-xs text-stone-600">{rulesText(statement.rules)}</p>

      {lines.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-medium">Ver cobrança por cobrança</summary>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-stone-200 text-left text-xs text-stone-600">
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Meio</th>
                  <th className="py-2 pr-3 text-right">Bruto</th>
                  <th className="py-2 pr-3 text-right">Tarifa MP</th>
                  <th className="py-2 pr-3 text-right">Taxa TrioVia</th>
                  <th className="py-2 pr-3 text-right">Líquido</th>
                  <th className="py-2">Repasse</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.order_ref} className="whitespace-nowrap border-b border-stone-100">
                    <td className="py-2 pr-3">{dayBR(l.created_at)}</td>
                    <td className="py-2 pr-3">{methodLabel(l.method)}</td>
                    <td className="py-2 pr-3 text-right">{brl(l.gross_cents)}</td>
                    <td className="py-2 pr-3 text-right">
                      {l.mp_fee_cents === null ? 'não informada' : brl(l.mp_fee_cents)}
                      {l.mp_fee_payer === 'triovia' && ' (paga pela TrioVia)'}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {brl(l.platform_fee_cents)} ({pctFromBps(l.platform_fee_bps)})
                    </td>
                    <td className="py-2 pr-3 text-right font-medium">
                      {l.net_cents === null ? 'a confirmar' : brl(l.net_cents)}
                    </td>
                    <td className="py-2">{payoutLabel(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {statement.truncated && (
            <p className="mt-2 text-xs text-stone-600">
              Lista limitada às {lines.length} mais recentes; os totais consideram todas.
            </p>
          )}
        </details>
      )}
    </section>
  );
}

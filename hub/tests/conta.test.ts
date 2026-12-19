import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ContaError,
  accountTokenVerifier,
  balanceCents,
  cancelContaOrder,
  cutoffAtFor,
  folioRecordId,
  isValidAccountToken,
  placeContaOrder,
  resolveConta,
  type ContaDataSource,
  type FolioRecord,
  type OrderRecord,
} from '../src/lib/conta';

/**
 * FOL-01 inc. 5 — `/conta/<token>` (folio.md §9). Dados 100% sintéticos.
 * Cobre: formato/verificador do token, kind=stay apenas, revogação por
 * desfecho e TTL, saldo derivado, covers ≤ pax, cutoff, escopo do
 * cancelamento e idempotência do place.
 */

const TOKEN = 'a'.repeat(64);
const PB_ID = /^[a-z0-9]{15}$/;
const NOW = new Date('2026-12-17T15:00:00Z'); // 12:00 BRT, antes do cutoff 16h

function folio(partial: Partial<FolioRecord> = {}): FolioRecord {
  return {
    id: 'fol_synth01',
    folio_ref: 'fol_synth01',
    place_id: 'plc_synth01',
    kind: 'stay',
    reservation_ref: 'res_synth01',
    room_label: 'Q-03',
    subfolios: ['H-1'],
    credit_limit_cents: null,
    account_token_verifier: accountTokenVerifier(TOKEN),
    account_token_expires_at: '2026-12-24T15:00:00Z',
    opened_at: '2026-12-17T14:00:00Z', // emitido 1h antes de NOW
    state: 'open',
    ...partial,
  };
}

function source(partial: Partial<ContaDataSource> = {}): ContaDataSource & { orders: OrderRecord[] } {
  const orders: OrderRecord[] = [];
  return {
    orders,
    findFolioByVerifier: async (v) => (v === accountTokenVerifier(TOKEN) ? folio() : null),
    fetchCharges: async () => [
      { label: 'Diária', qty: 1, amount_cents: 30000, service_date: '2026-12-17', subfolio_ref: null, state: 'posted' },
      { label: 'Cerveja', qty: 2, amount_cents: 2400, service_date: '2026-12-17', subfolio_ref: 'H-1', state: 'posted' },
      { label: 'Item estornado', qty: 1, amount_cents: 9999, service_date: '2026-12-17', subfolio_ref: null, state: 'voided' },
    ],
    fetchPayments: async () => [
      { method_ref: 'pix', amount_cents: 10000, refunded_amount_cents: 0, state: 'settled' },
      { method_ref: 'dinheiro', amount_cents: 5000, refunded_amount_cents: 0, state: 'authorized' },
    ],
    fetchOrders: async () => orders,
    findOrder: async (ref) => orders.find((o) => o.order_ref === ref) ?? null,
    fetchStay: async () => ({ pax_qty: 4, status: 'no_local' }),
    fetchMealCutoffLocal: async () => null,
    fetchMenuItems: async () => [
      { item_id: 'itm_jantar01', place_id: 'plc_synth01', category: 'jantar', name: 'Jantar — frango caipira', price_cents: 4500, is_available: true, sort_order: 1 },
      { item_id: 'itm_almoco01', place_id: 'plc_synth01', category: 'almoco', name: 'Almoço — peixe', price_cents: 3800, is_available: true, sort_order: 2 },
    ],
    createOrder: async (record) => {
      // Como o PocketBase 0.40.6: id de record só `^[a-z0-9]{15}$`.
      assert.match(String(record.id), PB_ID);
      const order = { ...record } as unknown as OrderRecord;
      orders.push(order);
      return order;
    },
    updateOrder: async (id, patch) => {
      const order = orders.find((o) => o.id === id)!;
      Object.assign(order, patch);
      return order;
    },
    ...partial,
  };
}

describe('FOL-01 inc.5 · token e verificador', () => {
  it('aceita só hex de 64 chars (2× traceId do tablet)', () => {
    assert.equal(isValidAccountToken(TOKEN), true);
    assert.equal(isValidAccountToken('a'.repeat(63)), false);
    assert.equal(isValidAccountToken('G-042'), false);
    assert.equal(isValidAccountToken(null), false);
  });

  it('verificador é SHA-256 hex, nunca o token', () => {
    const v = accountTokenVerifier(TOKEN);
    assert.match(v, /^[0-9a-f]{64}$/);
    assert.notEqual(v, TOKEN);
  });

  it('cutoff 16:00 BRT = 19:00 UTC; data inexistente rejeita', () => {
    assert.equal(cutoffAtFor('2026-12-17')!.toISOString(), '2026-12-17T19:00:00.000Z');
    assert.equal(cutoffAtFor('2026-02-31'), null);
    assert.equal(cutoffAtFor('17/12/2026'), null);
  });
});

describe('FOL-01 inc.5 · projeção sanitizada', () => {
  it('mostra itens posted, saldo derivado e teto de covers, sem refs internos', async () => {
    const view = await resolveConta(TOKEN, source(), NOW);
    assert.equal(view.status, 'open');
    assert.equal(view.roomLabel, 'Q-03');
    assert.equal(view.items.length, 2);
    assert.equal(view.balanceCents, 30000 + 2400 - 10000);
    assert.equal(view.maxCovers, 4);
    assert.equal(view.today.orderingOpen, true);
    const raw = JSON.stringify(view);
    assert.ok(!raw.includes('fol_synth01'));
    assert.ok(!raw.includes('res_synth01'));
    assert.ok(!raw.includes(TOKEN));
  });

  it('saldo ignora voided e payment não settled; refund parcial abate', () => {
    assert.equal(
      balanceCents(
        [{ label: 'x', qty: 1, amount_cents: 1000, service_date: '2026-12-17', state: 'posted' }],
        [{ method_ref: 'pix', amount_cents: 1000, refunded_amount_cents: 300, state: 'settled' }],
      ),
      300,
    );
  });

  it('token errado, agency, terminal e TTL vencido são not_found genérico', async () => {
    assert.equal((await resolveConta('b'.repeat(64), source(), NOW)).status, 'not_found');
    const agency = source({ findFolioByVerifier: async () => folio({ kind: 'agency' }) });
    assert.equal((await resolveConta(TOKEN, agency, NOW)).status, 'not_found');
    for (const state of ['settled', 'closed_unpaid', 'transferred']) {
      const terminal = source({ findFolioByVerifier: async () => folio({ state }) });
      assert.equal((await resolveConta(TOKEN, terminal, NOW)).status, 'not_found', state);
    }
    const expired = source({
      findFolioByVerifier: async () => folio({ account_token_expires_at: '2026-12-17T14:59:00Z' }),
    });
    assert.equal((await resolveConta(TOKEN, expired, NOW)).status, 'not_found');
  });

  it('LGPD-9: teto de 24h desde a emissão vence expires_at legado de 7 dias', async () => {
    // Emitido há 25h, expires_at ainda a 6 dias: not_found genérico.
    const velho = source({
      findFolioByVerifier: async () => folio({ opened_at: '2026-12-16T14:00:00Z' }),
    });
    assert.equal((await resolveConta(TOKEN, velho, NOW)).status, 'not_found');
    // Exatamente no teto (24h) já venceu; 23h59 ainda resolve.
    const noTeto = source({
      findFolioByVerifier: async () => folio({ opened_at: '2026-12-16T15:00:00Z' }),
    });
    assert.equal((await resolveConta(TOKEN, noTeto, NOW)).status, 'not_found');
    const dentro = source({
      findFolioByVerifier: async () => folio({ opened_at: '2026-12-16T15:01:00Z' }),
    });
    assert.equal((await resolveConta(TOKEN, dentro, NOW)).status, 'open');
    // Sem opened_at válido não prova idade do token: fail-closed.
    for (const opened_at of [null, '', 'lixo']) {
      const semAncora = source({
        findFolioByVerifier: async () => folio({ opened_at }),
      });
      assert.equal((await resolveConta(TOKEN, semAncora, NOW)).status, 'not_found');
    }
  });
});

describe('LGPD-9 · reemissão do token /conta (estadia >24h)', () => {
  it('reemitido usa issued_at: resolve mesmo com opened_at há 30h', async () => {
    // Aberto há 30h, reemitido há 1h, expires = issued + 24h.
    const reemitido = source({
      findFolioByVerifier: async () =>
        folio({
          opened_at: '2026-12-16T09:00:00Z',
          account_token_issued_at: '2026-12-17T14:00:00Z',
          account_token_expires_at: '2026-12-18T14:00:00Z',
        }),
    });
    assert.equal((await resolveConta(TOKEN, reemitido, NOW)).status, 'open');
    // No teto da reemissão (issued + 24h) já venceu, mesmo com
    // expires_at adulterado/legado apontando mais longe.
    const noTeto = source({
      findFolioByVerifier: async () =>
        folio({
          opened_at: '2026-12-15T09:00:00Z',
          account_token_issued_at: '2026-12-16T15:00:00Z',
          account_token_expires_at: '2026-12-24T15:00:00Z',
        }),
    });
    assert.equal((await resolveConta(TOKEN, noTeto, NOW)).status, 'not_found');
  });

  it('token anterior revogado: verificador antigo não resolve', async () => {
    // Reemissão troca o verificador; o folio só casa o token novo.
    const novo = 'c'.repeat(64);
    const src = source({
      findFolioByVerifier: async (v) =>
        v === accountTokenVerifier(novo)
          ? folio({
              account_token_verifier: accountTokenVerifier(novo),
              opened_at: '2026-12-16T09:00:00Z',
              account_token_issued_at: '2026-12-17T14:00:00Z',
              account_token_expires_at: '2026-12-18T14:00:00Z',
            })
          : null,
    });
    assert.equal((await resolveConta(TOKEN, src, NOW)).status, 'not_found');
    assert.equal((await resolveConta(novo, src, NOW)).status, 'open');
  });

  it('legado sem issued_at só até opened_at + 24h', async () => {
    for (const account_token_issued_at of [null, '', '  ']) {
      const dentro = source({
        findFolioByVerifier: async () =>
          folio({ account_token_issued_at, opened_at: '2026-12-16T15:01:00Z' }),
      });
      assert.equal((await resolveConta(TOKEN, dentro, NOW)).status, 'open');
      const fora = source({
        findFolioByVerifier: async () =>
          folio({ account_token_issued_at, opened_at: '2026-12-16T14:59:00Z' }),
      });
      assert.equal((await resolveConta(TOKEN, fora, NOW)).status, 'not_found');
    }
  });

  it('issued_at presente mas inválido/futuro é fail-closed, sem fallback', async () => {
    // opened_at recente salvaria se houvesse fallback — não há.
    for (const account_token_issued_at of ['lixo', '2026-12-17T16:00:00Z']) {
      const src = source({
        findFolioByVerifier: async () => folio({ account_token_issued_at }),
      });
      assert.equal(
        (await resolveConta(TOKEN, src, NOW)).status,
        'not_found',
        account_token_issued_at,
      );
    }
    // Skew pequeno do tablet (≤5 min) ainda resolve.
    const skew = source({
      findFolioByVerifier: async () =>
        folio({
          account_token_issued_at: '2026-12-17T15:03:00Z',
          account_token_expires_at: '2026-12-18T15:03:00Z',
        }),
    });
    assert.equal((await resolveConta(TOKEN, skew, NOW)).status, 'open');
  });

  it('agency/terminal com issued_at válido continuam not_found', async () => {
    const issued = {
      account_token_issued_at: '2026-12-17T14:00:00Z',
      account_token_expires_at: '2026-12-18T14:00:00Z',
    };
    const agency = source({
      findFolioByVerifier: async () => folio({ kind: 'agency', ...issued }),
    });
    assert.equal((await resolveConta(TOKEN, agency, NOW)).status, 'not_found');
    const terminal = source({
      findFolioByVerifier: async () => folio({ state: 'settled', ...issued }),
    });
    assert.equal((await resolveConta(TOKEN, terminal, NOW)).status, 'not_found');
  });
});

describe('FOL-01 inc.5 · order.place/cancel no canal público', () => {
  it('place nasce com preço e rótulo do cardápio server-side, nunca do cliente', async () => {
    const src = source();
    const order = await placeContaOrder(TOKEN, { service: 'dinner', covers: 3 }, src, NOW);
    assert.equal(order.state, 'placed');
    assert.equal(order.covers, 3);
    assert.equal(src.orders[0].source, 'tourist_qr');
    assert.equal((src.orders[0] as unknown as Record<string, unknown>).session_id, '');
    assert.equal(src.orders[0].unit_amount_cents, 4500);
    assert.equal(src.orders[0].item_label, 'Jantar — frango caipira');
    assert.equal(order.unitAmountCents, 4500);
  });

  it('itemId escolhe o item, mas preço continua do servidor', async () => {
    const src = source();
    const order = await placeContaOrder(
      TOKEN, { service: 'lunch', covers: 2, itemId: 'itm_almoco01' }, src, NOW,
    );
    assert.equal(order.unitAmountCents, 3800);
    assert.equal(order.itemLabel, 'Almoço — peixe');
  });

  it('sem item precificado rejeita ORDER_PRICE_UNAVAILABLE e não cria pedido', async () => {
    for (const items of [
      [],
      [{ item_id: 'x', place_id: 'plc_synth01', category: 'jantar', name: 'Sem preço', price_cents: 0, is_available: true }],
      [{ item_id: 'x', place_id: 'plc_synth01', category: 'jantar', name: 'Indisponível', price_cents: 4500, is_available: false }],
      [{ item_id: 'x', place_id: 'plc_synth01', category: 'bebida', name: 'Suco', price_cents: 1200, is_available: true }],
    ]) {
      const src = source({ fetchMenuItems: async () => items });
      await assert.rejects(
        placeContaOrder(TOKEN, { service: 'dinner', covers: 2 }, src, NOW),
        (e: unknown) => e instanceof ContaError && e.code === 'ORDER_PRICE_UNAVAILABLE',
      );
      assert.equal(src.orders.length, 0);
    }
    const src = source();
    await assert.rejects(
      placeContaOrder(TOKEN, { service: 'dinner', covers: 2, itemId: 'itm_inexistente' }, src, NOW),
      (e: unknown) => e instanceof ContaError && e.code === 'ORDER_PRICE_UNAVAILABLE',
    );
  });

  it('teto de crédito projeta covers × preço server-side', async () => {
    // Saldo atual 22400; 2 covers × 4500 = 9000 → 31400 > teto 30000.
    const src = source({ findFolioByVerifier: async () => folio({ credit_limit_cents: 30000 }) });
    await assert.rejects(
      placeContaOrder(TOKEN, { service: 'dinner', covers: 2 }, src, NOW),
      (e: unknown) => e instanceof ContaError && e.code === 'CREDIT_LIMIT_EXCEEDED',
    );
    assert.equal(src.orders.length, 0);
  });

  it('covers acima do pax rejeita ORDER_COVERS_EXCEEDED', async () => {
    await assert.rejects(
      placeContaOrder(TOKEN, { service: 'dinner', covers: 5 }, source(), NOW),
      (e: unknown) => e instanceof ContaError && e.code === 'ORDER_COVERS_EXCEEDED',
    );
  });

  it('depois do cutoff rejeita ORDER_CUTOFF_PASSED; amanhã usa o cutoff de amanhã', async () => {
    const after = new Date('2026-12-17T19:00:00Z');
    await assert.rejects(
      placeContaOrder(TOKEN, { service: 'dinner', covers: 2 }, source(), after),
      (e: unknown) => e instanceof ContaError && e.code === 'ORDER_CUTOFF_PASSED',
    );
    const tomorrow = await placeContaOrder(
      TOKEN,
      { service: 'dinner', covers: 2, serviceDate: '2026-12-18' },
      source(),
      after,
    );
    assert.equal(tomorrow.serviceDate, '2026-12-18');
  });

  it('estadia fora do local rejeita STAY_NOT_IN_HOUSE', async () => {
    const src = source({ fetchStay: async () => ({ pax_qty: 4, status: 'concluida' }) });
    await assert.rejects(
      placeContaOrder(TOKEN, { service: 'dinner', covers: 2 }, src, NOW),
      (e: unknown) => e instanceof ContaError && e.code === 'STAY_NOT_IN_HOUSE',
    );
  });

  it('replay com mesma idempotencyKey não duplica', async () => {
    const src = source();
    const a = await placeContaOrder(TOKEN, { service: 'dinner', covers: 2, idempotencyKey: 'k1' }, src, NOW);
    const b = await placeContaOrder(TOKEN, { service: 'dinner', covers: 2, idempotencyKey: 'k1' }, src, NOW);
    assert.equal(a.orderRef, b.orderRef);
    assert.equal(src.orders.length, 1);
  });

  it('cancel só do próprio folio; fulfilled não cancela; replay é seguro', async () => {
    const src = source();
    const order = await placeContaOrder(TOKEN, { service: 'dinner', covers: 2 }, src, NOW);
    const cancelled = await cancelContaOrder(TOKEN, order.orderRef, src, NOW);
    assert.equal(cancelled.state, 'cancelled');
    assert.equal((await cancelContaOrder(TOKEN, order.orderRef, src, NOW)).state, 'cancelled');

    src.orders.push({
      id: '0ordoutro010000', order_ref: 'ord_outro01', folio_ref: 'fol_outro',
      place_id: 'plc_synth01', service: 'dinner', service_date: '2026-12-17',
      covers: 1, cutoff_at: '2026-12-17T19:00:00Z', state: 'placed', source: 'app_tablet',
    });
    await assert.rejects(
      cancelContaOrder(TOKEN, 'ord_outro01', src, NOW),
      (e: unknown) => e instanceof ContaError && e.code === 'ORDER_NOT_FOUND',
    );

    src.orders[0].state = 'fulfilled';
    await assert.rejects(
      cancelContaOrder(TOKEN, order.orderRef, src, NOW),
      (e: unknown) => e instanceof ContaError && e.code === 'ORDER_ALREADY_FULFILLED',
    );
  });

  it('cancel depois do cutoff rejeita ORDER_CUTOFF_PASSED (Termos item 3)', async () => {
    const src = source();
    const order = await placeContaOrder(TOKEN, { service: 'dinner', covers: 2 }, src, NOW);
    const after = new Date('2026-12-17T19:00:00Z'); // cutoff exato
    await assert.rejects(
      cancelContaOrder(TOKEN, order.orderRef, src, after),
      (e: unknown) => e instanceof ContaError && e.code === 'ORDER_CUTOFF_PASSED',
    );
    assert.equal(src.orders[0].state, 'placed');
  });

  it('id do record é válido no PocketBase e igual à derivação do tablet', async () => {
    const src = source();
    const order = await placeContaOrder(TOKEN, { service: 'dinner', covers: 2 }, src, NOW);
    assert.match(order.orderRef, /^ord_[a-z0-9]{11}$/);
    const stored = src.orders[0];
    assert.match(stored.id, PB_ID);
    assert.equal(stored.id, `0${order.orderRef.replace('_', '')}`);
    assert.equal(stored.order_ref, order.orderRef);
    // Mesmos vetores de folio_record_id.dart
    assert.equal(folioRecordId('ord_abc123def45'), '0ordabc123def45');
    assert.equal(folioRecordId('0ordabc123def45'), '0ordabc123def45');
    assert.match(folioRecordId('ord_outro01'), PB_ID);
    assert.notEqual(folioRecordId('ord_outro01'), folioRecordId('ORD-outro01'));
  });

  it('corrida de replay: create duplicado devolve o pedido existente', async () => {
    const src = source();
    const first = await placeContaOrder(
      TOKEN, { service: 'dinner', covers: 2, idempotencyKey: 'k-race' }, src, NOW,
    );
    // Simula a corrida: findOrder inicial não vê, create colide no id.
    let finds = 0;
    const racing = source({
      findOrder: async (ref) => {
        finds += 1;
        return finds === 1 ? null : (src.orders.find((o) => o.order_ref === ref) ?? null);
      },
      createOrder: async () => { throw new Error('duplicate id'); },
    });
    const replay = await placeContaOrder(
      TOKEN, { service: 'dinner', covers: 2, idempotencyKey: 'k-race' }, racing, NOW,
    );
    assert.equal(replay.orderRef, first.orderRef);
  });
});

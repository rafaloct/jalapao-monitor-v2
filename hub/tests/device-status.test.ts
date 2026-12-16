import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  agoLabel,
  buildTabletRows,
  latestPerTablet,
  parsePbTime,
  summarize,
  tabletState,
  type DeviceStatusRecord,
} from '../src/lib/device-status';

// 15/12/2026 12:00 UTC = 09:00 BRT
const NOW = new Date('2026-12-15T12:00:00Z');

function pbTime(minAgo: number): string {
  // formato que o PocketBase devolve: "2026-12-15 11:58:00.000Z"
  return new Date(NOW.getTime() - minAgo * 60_000).toISOString().replace('T', ' ');
}

function rec(over: Partial<DeviceStatusRecord> = {}): DeviceStatusRecord {
  return {
    id: 'r1',
    tablet_id: 'TAB-01',
    account_kind: 'posto',
    posto_label: 'posto-03',
    token_valid: true,
    pending_count: 0,
    oldest_pending_at: '',
    last_sync_ok_at: pbTime(2),
    last_error_kind: 'nenhum',
    consecutive_failures: 0,
    reported_at: pbTime(2),
    updated: pbTime(2),
    ...over,
  };
}

describe('tabletState', () => {
  it('em dia: conta de posto, sem pendência, visto agora', () => {
    assert.deepEqual(tabletState(rec(), NOW), { state: 'ok', label: 'Em dia' });
  });

  it('calado passa na frente de tudo depois de 30 min sem notícia', () => {
    const r = rec({ updated: pbTime(45), account_kind: 'nenhuma' });
    assert.deepEqual(tabletState(r, NOW), { state: 'calado', label: 'Sem notícia há 45 min' });
    assert.equal(tabletState(rec({ updated: pbTime(30) }), NOW).state, 'ok');
  });

  it('sem conta, conta de gestão e conta vencida pedem vínculo', () => {
    assert.deepEqual(tabletState(rec({ account_kind: 'nenhuma', posto_label: '' }), NOW), {
      state: 'sem_conta',
      label: 'Sem conta de posto',
    });
    assert.equal(tabletState(rec({ account_kind: 'gestao' }), NOW).label, 'Conta de gestão, não de posto');
    assert.equal(tabletState(rec({ token_valid: false }), NOW).label, 'Conta do posto vencida');
  });

  it('erro só conta enquanto há falhas seguidas; sem rede não é erro', () => {
    assert.deepEqual(
      tabletState(rec({ last_error_kind: 'recusado', consecutive_failures: 2 }), NOW),
      { state: 'erro', label: 'Servidor recusou registros' },
    );
    assert.equal(tabletState(rec({ last_error_kind: 'recusado', consecutive_failures: 0 }), NOW).state, 'ok');
    assert.equal(tabletState(rec({ last_error_kind: 'sem_rede', consecutive_failures: 4 }), NOW).state, 'ok');
  });

  it('pendência só vira alerta depois de 30 min parada', () => {
    assert.deepEqual(tabletState(rec({ pending_count: 3, oldest_pending_at: pbTime(10) }), NOW), {
      state: 'ok',
      label: 'Enviando',
    });
    assert.deepEqual(tabletState(rec({ pending_count: 3, oldest_pending_at: pbTime(130) }), NOW), {
      state: 'pendente',
      label: '3 registros parados há 2 h',
    });
    assert.equal(
      tabletState(rec({ pending_count: 1, oldest_pending_at: pbTime(40) }), NOW).label,
      '1 registro parado há 40 min',
    );
  });
});

describe('buildTabletRows', () => {
  it('fica com o registro mais recente de cada tablet (reinstalação)', () => {
    const rows = latestPerTablet([
      rec({ id: 'velho', updated: pbTime(600) }),
      rec({ id: 'novo', updated: pbTime(1) }),
      rec({ id: 'outro', tablet_id: 'TAB-02' }),
      rec({ id: 'vazio', tablet_id: '  ' }),
    ]);
    assert.deepEqual(rows.map((r) => r.id).sort(), ['novo', 'outro']);
  });

  it('ordena pelo que pede ação e, dentro do estado, pelo número do tablet', () => {
    const rows = buildTabletRows(
      [
        rec({ id: 'a', tablet_id: 'TAB-10' }),
        rec({ id: 'b', tablet_id: 'TAB-2' }),
        rec({ id: 'c', tablet_id: 'TAB-05', updated: pbTime(90) }),
        rec({ id: 'd', tablet_id: 'TAB-07', account_kind: 'nenhuma' }),
      ],
      NOW,
    );
    assert.deepEqual(
      rows.map((r) => r.tabletId),
      ['TAB-05', 'TAB-07', 'TAB-2', 'TAB-10'],
    );
    assert.deepEqual(summarize(rows), { calado: 1, sem_conta: 1, erro: 0, pendente: 0, ok: 2 });
  });

  it('mostra hora em BRT, conta sem e-mail e aviso de relógio', () => {
    const [row] = buildTabletRows(
      [rec({ app_version: '2.3.0+3', build_sha: 'abc1234', reported_at: pbTime(-20) })],
      NOW,
    );
    assert.equal(row.account, 'posto-03');
    assert.equal(row.version, '2.3.0+3 · abc1234');
    assert.equal(row.seenLabel, 'Hoje 08:58');
    assert.equal(row.seenAgo, 'há 2 min');
    assert.equal(row.clockSkewMin, 22);
    const [semConta] = buildTabletRows([rec({ account_kind: 'nenhuma', app_version: '' })], NOW);
    assert.equal(semConta.account, 'Sem conta');
    assert.equal(semConta.version, '—');
    assert.equal(semConta.clockSkewMin, null);
    assert.equal(semConta.placeId, '');

    const [comLocal] = buildTabletRows([rec({ place_id: 'plc_ceica' })], NOW);
    assert.equal(comLocal.placeId, 'plc_ceica');
  });
});

describe('utilitários', () => {
  it('agoLabel', () => {
    assert.equal(agoLabel(null, NOW), '');
    assert.equal(agoLabel(new Date(NOW.getTime() - 30_000), NOW), 'agora');
    assert.equal(agoLabel(new Date(NOW.getTime() - 3 * 3_600_000), NOW), 'há 3 h');
    assert.equal(agoLabel(new Date(NOW.getTime() - 72 * 3_600_000), NOW), 'há 3 dias');
  });

  it('parsePbTime aceita o formato do PocketBase e rejeita lixo', () => {
    assert.equal(parsePbTime('2026-12-15 11:58:00.000Z')?.toISOString(), '2026-12-15T11:58:00.000Z');
    assert.equal(parsePbTime(''), null);
    assert.equal(parsePbTime('não é data'), null);
  });
});

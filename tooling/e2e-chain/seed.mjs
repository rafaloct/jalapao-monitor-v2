// Semeia o PocketBase LOCAL de teste do e2e da cadeia com dados 100%
// sintéticos. Recusa qualquer URL que não seja loopback: este script APAGA
// as collections operacionais antes de semear.
//
// Uso (normalmente via pb-local.sh):
//   E2E_PB_URL=http://127.0.0.1:8090 node tooling/e2e-chain/seed.mjs <cenario>
//
// Cenários (cumulativos):
//   base     — atrativos de cada tipo + contas sintéticas. Ponto de partida
//              dos roteiros no tablet (docs/operations/E2E_CHAIN.md §4).
//   tablet   — base + 1 grupo esquecido de ONTEM (BRT) no Fervedouro A, para
//              o roteiro de remoção auditada (F-05).
//   situacao — base + retrato do dia relativo a "agora", conferido pelos
//              testes Playwright (hub/e2e/cadeia.spec.ts).
//
// Horários são relativos ao momento do seed e gravados em UTC (o PB armazena
// UTC; a política BRT está em docs/TIMEZONE_POLICY.md).

import { E2E, PLACES, USERS } from './fixtures.mjs';

const URL_PB = process.env.E2E_PB_URL || 'http://127.0.0.1:8090';
const cenario = process.argv[2] || 'situacao';
if (!['base', 'tablet', 'situacao'].includes(cenario)) {
  console.error(`[seed] cenário desconhecido: ${cenario} (base|tablet|situacao)`);
  process.exit(2);
}

const host = new URL(URL_PB).hostname;
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
  console.error(`[seed] RECUSADO: ${URL_PB} não é loopback. Este script apaga dados e só roda no PB local de teste.`);
  process.exit(3);
}

const ADMIN = {
  identity: process.env.E2E_ADMIN_EMAIL || 'e2e-admin@example.invalid',
  password: process.env.E2E_ADMIN_PASS || 'e2e-superuser-sintetico',
};

let token = '';
async function api(method, path, body) {
  const res = await fetch(`${URL_PB}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

/** "YYYY-MM-DD HH:mm:ss.sssZ" (formato de data do PocketBase, UTC). */
const pbDate = (d) => d.toISOString().replace('T', ' ');
const NOW = Date.now();
const MIN = 60_000;
const ago = (min) => pbDate(new Date(NOW - min * MIN));

/** Ontem em BRT às hh:mm (BRT = UTC-3 fixo, sem horário de verão). */
function yesterdayBRT(hh, mm = 0) {
  const brt = new Date(NOW - 3 * 60 * MIN);
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate() - 1, hh + 3, mm, 0));
}

const WIPE = [
  'manual_adjustment_events',
  'visits',
  'place_visits',
  'reservations',
  'normative_capacities',
  'place_events',
  'places',
];

async function wipe(collection) {
  for (;;) {
    const page = await api('GET', `/api/collections/${collection}/records?perPage=200&fields=id`);
    if (!page.items.length) return;
    for (const r of page.items) await api('DELETE', `/api/collections/${collection}/records/${r.id}`);
  }
}

async function create(collection, data) {
  return api('POST', `/api/collections/${collection}/records`, data);
}

async function upsertUser(u) {
  const found = await api('GET', `/api/collections/users/records?filter=${encodeURIComponent(`email="${u.email}"`)}`);
  const body = { ...u, passwordConfirm: u.password, emailVisibility: false, verified: true };
  if (found.items.length) await api('PATCH', `/api/collections/users/records/${found.items[0].id}`, body);
  else await create('users', body);
}

async function seedBase() {
  for (const p of Object.values(PLACES)) {
    await create('places', {
      id: p.id,
      name: p.name,
      type: p.type,
      capacity_total: p.capacity,
      latitude: p.lat,
      longitude: p.lng,
      owner_name: 'E2E sintético',
      status: 'active',
      operating_hours: '',
      created_at_v2: '2026-01-01 12:00:00.000Z',
      // Campo date vazio volta "" e quebra o Place.fromJson do app no syncDown.
      approved_at: '2026-01-02 12:00:00.000Z',
      requires_community_approval: false,
      community_approval_status: 'not_required',
      public_layer_visibility: 'public_approved',
    });
  }
  for (const u of USERS) await upsertUser(u);
}

/**
 * Grupos esquecidos abertos desde ontem (BRT) — gatilho do aviso "aberto
 * desde um dia anterior" no tablet (o pullPeers baixa grupos abertos de
 * qualquer dia). Roteiros F-05 e C-04 da matriz.
 */
async function seedTablet() {
  const A = PLACES.fervedouroA;
  const legacy = (id, extra) => create('visits', {
    id, group_id: id, atrativo: A.name, tablet_id: 'TAB-E2E-SEED', capacity_limit: A.capacity,
    entry_time: '', exit_time: '', ...extra,
  });
  // Na fila desde ontem → queue_removal; na água desde ontem → occupancy_recount.
  await legacy(E2E.staleQueued, { pax_qty: 3, status: 'fila', arrival_time: pbDate(yesterdayBRT(12)), group_name: 'G-090' });
  await legacy(E2E.staleWater, { pax_qty: 2, status: 'agua', arrival_time: pbDate(yesterdayBRT(16)), entry_time: pbDate(yesterdayBRT(16, 10)), group_name: 'G-091' });
  await create('place_visits', {
    id: E2E.staleCounter, place_id: PLACES.cachoeiraA.id, pax_qty: 5, arrival_time: pbDate(yesterdayBRT(15)),
    status: 'visiting', tablet_id: 'TAB-E2E-SEED', group_name: 'G-092',
  });
}

/**
 * Retrato do dia. Resultado esperado (conferido em hub/e2e/cadeia.spec.ts e
 * na matriz do E2E_CHAIN.md §6):
 *   Fervedouro A — 4 na água (G-001, espelhado em place_visits: conta 1×),
 *                  fila 2 grupos/5 pessoas (G-002 com QR, G-006), G-003
 *                  concluído, G-005 removido (ignorado) → Movimentado.
 *   Fervedouro B — só 1 grupo na fila há 4 h (esquecido) → fora da fila
 *                  pública → Sem registro recente; telão avisa "há mais de 3 h".
 *   Cachoeira A  — 4 no local de 20, entradas recentes → Livre.
 *   Cachoeira B  — 10 no local de 10 → Lotado.
 *   Cachoeira C  — só um grupo "no local" desde ontem 23:30 BRT (= 02:30 UTC
 *                  de HOJE): fora do dia BRT → ocupação 0, Sem registro
 *                  recente. Um filtro por meia-noite UTC o contaria (D-01).
 *   Pousada      — 1 reserva futura, 1 no local (4), 1 concluída (2).
 *   Restaurante  — 1 no local (6).
 */
async function seedSituacao() {
  const A = PLACES.fervedouroA;
  const B = PLACES.fervedouroB;
  const legacy = (id, place, extra) => ({
    id, group_id: id, atrativo: place.name, tablet_id: 'TAB-E2E-SEED', capacity_limit: place.capacity,
    entry_time: '', exit_time: '', ...extra,
  });
  await create('visits', legacy(E2E.g001, A, { pax_qty: 4, status: 'agua', arrival_time: ago(12), entry_time: ago(10), group_name: 'G-001' }));
  await create('visits', legacy(E2E.g002, A, { pax_qty: 3, status: 'fila', arrival_time: ago(5), group_name: 'G-002', queue_token: E2E.queueToken }));
  await create('visits', legacy(E2E.g006, A, { pax_qty: 2, status: 'fila', arrival_time: ago(2), group_name: 'G-006' }));
  await create('visits', legacy(E2E.g003, A, { pax_qty: 2, status: 'concluido', arrival_time: ago(70), entry_time: ago(60), exit_time: ago(30), group_name: 'G-003' }));
  await create('visits', legacy(E2E.g005, A, { pax_qty: 5, status: 'removido', arrival_time: ago(8), exit_time: ago(1), group_name: 'G-005' }));
  // Mesmo id do legado em place_visits (caso real de 12/12/2026): 4, não 8.
  await create('place_visits', { id: E2E.g001, place_id: A.id, pax_qty: 4, arrival_time: ago(12), status: 'visiting', tablet_id: 'TAB-E2E-SEED', group_name: 'G-001' });

  // Fila esquecida: some da situação pública, mas o telão avisa.
  await create('visits', legacy(E2E.g004, B, { pax_qty: 5, status: 'fila', arrival_time: ago(240), group_name: 'G-004' }));

  const pv = (place, pax, arrivalMin, exitMin) => create('place_visits', {
    place_id: place.id, pax_qty: pax, arrival_time: ago(arrivalMin), tablet_id: 'TAB-E2E-SEED',
    status: exitMin === undefined ? 'visiting' : 'exited', exit_time: exitMin === undefined ? '' : ago(exitMin),
  });
  await pv(PLACES.cachoeiraA, 3, 20);
  await pv(PLACES.cachoeiraA, 1, 6);
  await pv(PLACES.cachoeiraA, 5, 80, 15);
  await pv(PLACES.cachoeiraB, 6, 40);
  await pv(PLACES.cachoeiraB, 4, 15);
  // Virada do dia BRT (D-01): 23:30 BRT de ontem = 02:30 UTC de hoje.
  await create('place_visits', {
    id: E2E.lateYesterday, place_id: PLACES.cachoeiraC.id, pax_qty: 2, arrival_time: pbDate(yesterdayBRT(23, 30)),
    status: 'visiting', tablet_id: 'TAB-E2E-SEED', group_name: 'G-099',
  });

  const res = (place, extra) => create('reservations', { place_id: place.id, tablet_id: 'TAB-E2E-SEED', is_estimated: false, channel: 'walk_in', ...extra });
  await res(PLACES.pousada, { pax_qty: 2, status: 'reserva', scheduled_time: pbDate(new Date(NOW + 120 * MIN)), guest_name: 'Grupo sintético 1' });
  await res(PLACES.pousada, { pax_qty: 4, status: 'no_local', arrival_time: ago(50), guest_name: 'Grupo sintético 2' });
  await res(PLACES.pousada, { pax_qty: 2, status: 'concluida', arrival_time: ago(100), exit_time: ago(20), guest_name: 'Grupo sintético 3' });
  await res(PLACES.restaurante, { pax_qty: 6, status: 'no_local', arrival_time: ago(25), table_label: 'Mesa 1' });
}

const auth = await api('POST', '/api/collections/_superusers/auth-with-password', ADMIN);
token = auth.token;
for (const c of WIPE) await wipe(c);
await seedBase();
if (cenario === 'tablet') await seedTablet();
if (cenario === 'situacao') await seedSituacao();

const count = async (c) => (await api('GET', `/api/collections/${c}/records?perPage=1&fields=id`)).totalItems;
const resumo = await Promise.all(['places', 'visits', 'place_visits', 'reservations'].map(async (c) => `${c}=${await count(c)}`));
console.log(`[seed] cenário "${cenario}" aplicado em ${URL_PB}: ${resumo.join(' ')}`);
console.log(`[seed] contas sintéticas: ${USERS.map((u) => `${u.email} (${u.role})`).join(', ')} — senha via E2E_MANAGER_PASSWORD (efêmera local, não versionada)`);

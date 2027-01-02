// PocketBase falso para os testes de navegador das páginas do turista.
// Responde só ao que o hub lê (GET /api/collections/<c>/records) com dados
// sintéticos relativos ao momento da requisição. Ignora filtros: cada
// collection devolve o seu cenário inteiro. Nunca use dados reais aqui.
import http from 'node:http';

const PORT = Number(process.env.MOCK_PB_PORT || 8099);
const CEICA = 'gc8g1v2cvo6kj82'; // ids reais do pacote de mídia (copy e foto)
const VELHA = 'szmnj01fymt9rxn';
const BURITIS = 'e2eburitis00001'; // sintético: vizinho do Ceiça no corredor de Mateiros
// Coordenadas públicas do cadastro (data/catalog/atrativos_jalapao_seed_v1.json).
const COORDS = {
  [CEICA]: [-10.37213, -46.52358],
  [VELHA]: [-10.26108, -46.88379],
  [BURITIS]: [-10.41473, -46.51584],
};

const pbDate = (msAgo) => new Date(Date.now() - msAgo).toISOString().replace('T', ' ');
const pbFuture = (msAhead) => new Date(Date.now() + msAhead).toISOString().replace('T', ' ');
const min = 60_000;

function place(id, name, type, capacity) {
  return {
    id, name, type, capacity_total: capacity, status: 'active',
    latitude: COORDS[id]?.[0] ?? -10.55, longitude: COORDS[id]?.[1] ?? -46.42, owner_name: '', contact_phone: '',
    description: '', operating_hours: '', image: '', created_at_v2: '', approved_at: '',
  };
}

function scenario() {
  // Fervedouro do Ceiça: G-8 na água (4) gravado no legado E espelhado em
  // place_visits com o mesmo id (caso real de 12/12/2026), G-9 na fila (4).
  const visits = [
    { id: 'e2eg8aaaaaaaaaa', group_id: 'e2eg8aaaaaaaaaa', atrativo: 'Fervedouro do Ceiça', tablet_id: 'TAB-E2E',
      pax_qty: 4, status: 'agua', arrival_time: pbDate(12 * min), entry_time: pbDate(10 * min), exit_time: '',
      capacity_limit: 10, group_name: 'G-008' },
    { id: 'e2eg9aaaaaaaaaa', group_id: 'e2eg9aaaaaaaaaa', atrativo: 'Fervedouro do Ceiça', tablet_id: 'TAB-E2E',
      pax_qty: 4, status: 'fila', arrival_time: pbDate(5 * min), entry_time: '', exit_time: '',
      capacity_limit: 10, group_name: 'G-009' },
    { id: 'e2egsaaaaaaaaaa', group_id: 'e2egsaaaaaaaaaa', atrativo: 'Fervedouro Sintetico E2E', tablet_id: 'TAB-E2E',
      pax_qty: 77, status: 'fila', arrival_time: pbDate(5 * min), entry_time: '', exit_time: '',
      capacity_limit: 500, group_name: 'G-077' },
  ];
  const place_visits = [
    { id: 'e2eg8aaaaaaaaaa', place_id: CEICA, pax_qty: 4, arrival_time: pbDate(12 * min), exit_time: '',
      status: 'visiting', tablet_id: 'TAB-E2E', notes: '', group_name: 'G-008' },
  ];
  return {
    // Ceiça com horário cadastrado em texto livre; tem gente, nunca "fechado".
    places: [{ ...place(CEICA, 'Fervedouro do Ceiça', 'fervedouro', 10), operating_hours: '8h às 17h' }, place(VELHA, 'Cachoeira da Velha', 'cachoeira', 40), place(BURITIS, 'Fervedouro dos Buritis', 'fervedouro', 10),
      // Nunca podem aparecer em tela pública nem entrar em conta nenhuma:
      // cadastro de teste e praia sem aprovação comunitária (CLPI).
      place('e2esintetico001', 'Fervedouro Sintetico E2E', 'fervedouro', 500), place('e2eprainha00001', 'Prainha Sem Aprovacao', 'praia_fluvial', 30)],
    visits, place_visits,
    reservations: [], normative_capacities: [], manual_adjustment_events: [], place_events: [],
    place_offers: [{
      id: 'ofere2e00000001', op_id: 'offer-e2e-01', place_id: CEICA,
      category: 'meal_today', title: 'Almoço hoje', body: '',
      price_text: 'R$ 40 por pessoa', valid_from: pbDate(2 * min), valid_to: pbFuture(2 * 60 * min),
      meeting_point: 'Portaria', max_pax: 20, contact_channel: 'on_site',
      broadcast_channels: ['fila_page', 'tv', 'hub_feed', 'guide_feed'],
      origin: 'structured', template_ref: 'almoco_hoje', source_role: 'operador',
      state: 'published', verification_status: 'unverified', source_ref: '',
      verified_by: '', notes: '', device_id: 'TAB-E2E', source: 'app_tablet',
      updated_at: pbDate(2 * min),
    }],
    community_associations: [], community_approvals: [],
  };
}

// Interruptor dos testes: POST /__e2e/down simula o servidor fora do ar
// (503 em toda coleção) até POST /__e2e/up.
let down = false;
// POST /__e2e/lento segura toda coleção por 12 s (sinal que conecta e não entrega) até /__e2e/rapido.
let lento = false;
// POST /__e2e/luz-on acrescenta os lugares da faixa "pela luz do dia" (#507);
// desligado por padrão para não mudar as contagens dos outros testes.
// Estado global do processo, como o /__e2e/down: só turista.spec.ts usa, e o
// Playwright roda cada arquivo num único worker. Não ligue fullyParallel nem
// use --repeat-each com mais de um worker: um teste desligaria o do outro.
let luz = false;
const LUZ = [
  ['rs09rjb3k1ftpb7', 'Serra do Espírito Santo', 'atrativo_cultural'],
  ['8ueo8cvlgayz5x4', 'Dunas do Jalapão', 'atrativo_cultural'],
  ['umy9luqg6s4ujid', 'Pedra Furada', 'atrativo_cultural'],
];

// Cadastro no texto padronizado do CADASTUR (lib/hospitality-description.ts).
const HOSPEDAGEM = [
  ['e2epousada00001', 'Pousada Flor do Buriti', 'pousada', 'Cama e Café'],
  ['e2erestaur00001', 'Restaurante Sabor do Cerrado', 'restaurante', 'Matriz'],
].map(([id, name, type, categoria]) => ({
  ...place(id, name, type, 20),
  description: `Coordenadas aproximadas da sede municipal — corrigir via GPS no primeiro uso em campo.  CADASTUR 2026T3 — ${categoria}; endereço: RUA DAS FLORES QUADRA 1;LOTE 2  Mateiros Fonte: CADASTUR/MTur 3º trimestre 2026 (ODbL). Município: Mateiros.`,
  operating_hours: '08:00-12:00; 14h-18h',
}));

http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/__e2e/luz-on' || url.pathname === '/__e2e/luz-off') {
    luz = url.pathname === '/__e2e/luz-on';
    res.statusCode = 204;
    return res.end();
  }
  if (url.pathname === '/__e2e/down' || url.pathname === '/__e2e/up') {
    down = url.pathname === '/__e2e/down';
    res.statusCode = 204;
    return res.end();
  }
  if (url.pathname === '/__e2e/lento' || url.pathname === '/__e2e/rapido') {
    lento = url.pathname === '/__e2e/lento';
    res.statusCode = 204;
    return res.end();
  }
  const m = url.pathname.match(/^\/api\/collections\/([^/]+)\/records\/?$/);
  res.setHeader('Content-Type', 'application/json');
  // O telão e o SDK no navegador chamam o PB direto (outra origem).
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  // Realtime (SSE) não é simulado: o telão cai no polling.
  if (url.pathname === '/api/realtime') { res.statusCode = 404; return res.end('{}'); }
  if (url.pathname.startsWith('/api/files/')) {
    res.setHeader('Content-Type', 'image/gif');
    return res.end(Buffer.from('R0lGODlhAQABAIAAAMhaFwAAACwAAAAAAQABAAACAkQBADs=', 'base64'));
  }
  if (url.pathname === '/api/health') return res.end('{"code":200,"message":"ok"}');
  if (down && m) { res.statusCode = 503; return res.end('{"code":503,"message":"unavailable","data":{}}'); }
  if (!m) { res.statusCode = 404; return res.end('{"code":404,"message":"not found","data":{}}'); }
  const items = scenario()[m[1]] ?? [];
  if (luz && m[1] === 'places') items.push(...LUZ.map(([id, name, type]) => ({ ...place(id, name, type, 30), image: 'foto.gif' })), ...HOSPEDAGEM);
  const perPage = Number(url.searchParams.get('perPage') || 30);
  const body = JSON.stringify({ page: 1, perPage, totalItems: items.length, totalPages: 1, items: items.slice(0, perPage) });
  setTimeout(() => res.end(body), lento ? 12_000 : 0);
}).listen(PORT, '127.0.0.1', () => console.log(`mock-pb on :${PORT}`));

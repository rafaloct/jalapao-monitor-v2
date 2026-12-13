// Identificadores do cenário sintético do e2e da cadeia. Fonte única para
// seed.mjs, check.mjs e hub/e2e/cadeia.spec.ts. Nada aqui é dado real:
// nomes terminam em "Sintético", contas usam o domínio reservado .invalid
// (RFC 2606) e só existem no PocketBase local descartável.

// ids do PocketBase: 15 caracteres [a-z0-9].
export const PLACES = {
  fervedouroA: { id: 'e2eferva0000001', name: 'Fervedouro A Sintético', type: 'fervedouro', capacity: 10, lat: -10.40, lng: -46.50 },
  fervedouroB: { id: 'e2efervb0000001', name: 'Fervedouro B Sintético', type: 'fervedouro', capacity: 10, lat: -10.42, lng: -46.52 },
  cachoeiraA: { id: 'e2ecacha0000001', name: 'Cachoeira A Sintética', type: 'cachoeira', capacity: 20, lat: -10.30, lng: -46.80 },
  cachoeiraB: { id: 'e2ecachb0000001', name: 'Cachoeira B Sintética', type: 'cachoeira', capacity: 10, lat: -10.32, lng: -46.82 },
  cachoeiraC: { id: 'e2ecachc0000001', name: 'Cachoeira C Sintética', type: 'cachoeira', capacity: 25, lat: -10.34, lng: -46.84 },
  pousada: { id: 'e2epous00000001', name: 'Pousada Sintética', type: 'pousada', capacity: 30, lat: -10.55, lng: -46.42 },
  restaurante: { id: 'e2erest00000001', name: 'Restaurante Sintético', type: 'restaurante', capacity: 40, lat: -10.56, lng: -46.43 },
};

export const E2E = {
  g001: 'e2eg001aaaaaaaa',
  g002: 'e2eg002aaaaaaaa',
  g003: 'e2eg003aaaaaaaa',
  g004: 'e2eg004aaaaaaaa',
  g005: 'e2eg005aaaaaaaa',
  g006: 'e2eg006aaaaaaaa',
  staleQueued: 'e2eg090aaaaaaaa',
  staleWater: 'e2eg091aaaaaaaa',
  staleCounter: 'e2eg092aaaaaaaa',
  lateYesterday: 'e2eg099aaaaaaaa',
  // Formato do QUEUE-01: ^[a-z0-9]{20,40}$.
  queueToken: 'e2efilasinteticag002token',
};

// Senhas de contas que só existem no PB local descartável.
export const USERS = [
  { email: 'gestor-e2e@example.invalid', password: 'e2e-gestor-sintetico', role: 'coordenador', name: 'Gestor E2E' },
];

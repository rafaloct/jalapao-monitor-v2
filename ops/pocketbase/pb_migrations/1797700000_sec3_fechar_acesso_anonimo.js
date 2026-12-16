/// <reference path="../pb_data/types.d.ts" />

// SEC-3: fecha list/view/create/update anônimos nas collections operacionais.
//
// Pré-requisitos obrigatórios antes de aplicar em produção:
//   1. Todos os portais públicos do Hub (/atrativos, /guia, /fila, /tv)
//      lendo pelo servidor com a conta de serviço (`PB_SERVICE_EMAIL`).
//   2. Todos os tablets em campo vinculados a contas `posto-NN` (papel
//      `operador` via `DeviceSession`). Um tablet sem conta para de
//      sincronizar quando esta migration sobe.
//
// Segurança:
//   - `CONTA_COM_PAPEL` exige usuário autenticado em `users` com `role != ""`,
//     bloqueando também contas criadas pelo cadastro aberto sem papel atribuído.
//   - `OPERACAO_CAMPO` libera escrita operacional para `operador`, `gestor`,
//     `gerente`, `coordenador` e `admin`.
//   - `GESTAO` restringe criação/edição de `places` a `gestor`, `gerente`,
//     `coordenador` e `admin`.
//   - Collections append-only (`manual_adjustment_events`, `print_jobs`)
//     preservam `updateRule: null` e `deleteRule: null`.
//
// Idempotente e reversível (`down` restaura exatamente as regras anteriores).

const CONTA_COM_PAPEL =
  '@request.auth.collectionName = "users" && @request.auth.role != ""';

const OPERACAO_CAMPO =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "operador" || ' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin")';

const GESTAO =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin")';

const NOVO = {
  visits: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  place_visits: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  reservations: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  places: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: GESTAO,
    updateRule: GESTAO,
  },
  normative_capacities: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
  },
  manual_adjustment_events: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
  },
  print_jobs: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
  },
  receipts: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  daily_closes: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  close_divergences: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  tickets: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  ticket_uses: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  menu_orders: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  place_events: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  place_offers: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
    createRule: OPERACAO_CAMPO,
    updateRule: OPERACAO_CAMPO,
  },
  ticket_products: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
  },
  menu_items: {
    listRule: CONTA_COM_PAPEL,
    viewRule: CONTA_COM_PAPEL,
  },
};

const ANTERIOR = {
  visits: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  place_visits: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  reservations: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  places: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  normative_capacities: { listRule: "", viewRule: "" },
  manual_adjustment_events: { listRule: "", viewRule: "", createRule: "" },
  print_jobs: { listRule: "", viewRule: "", createRule: "" },
  receipts: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  daily_closes: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  close_divergences: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  tickets: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  ticket_uses: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  menu_orders: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  place_events: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  place_offers: { listRule: "", viewRule: "", createRule: "", updateRule: "" },
  ticket_products: { listRule: "", viewRule: "" },
  menu_items: { listRule: "", viewRule: "" },
};

function aplicar(app, mapa) {
  for (const [name, rules] of Object.entries(mapa)) {
    let col;
    try {
      col = app.findCollectionByNameOrId(name);
    } catch (_) {
      continue; // coleção ainda não existe neste ambiente
    }
    for (const [field, value] of Object.entries(rules)) {
      col[field] = value;
    }
    app.save(col);
  }
}

migrate(
  (app) => aplicar(app, NOVO),
  (app) => aplicar(app, ANTERIOR),
);

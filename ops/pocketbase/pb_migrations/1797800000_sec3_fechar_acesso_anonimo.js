/// <reference path="../pb_data/types.d.ts" />

// SEC-3: fecha list/view/create/update anônimos em 18 collections operacionais
// do PocketBase, preservando integralmente a proteção comunitária CLPI/AUD-5
// em `places` e as travas de `tablet_id` em `device_status`.
//
// Pré-requisitos obrigatórios antes de aplicar em produção:
//   1. PR #283 integrado e publicado (/tv lendo pelo servidor com PB_SERVICE_EMAIL).
//   2. Todos os tablets em campo vinculados a contas `posto-NN` (papel
//      `operador` via `DeviceSession`, conferido na aba Tablets).
//
// Segurança:
//   - `CONTA_COM_PAPEL` exige usuário autenticado em `users` com `role != ""`,
//     bloqueando anônimos e contas criadas via cadastro aberto sem papel.
//   - `places` combina `GESTAO_OU_LIDERANCA` com as regras CLPI/AUD-5
//     (`PLACES_PUBLIC_VISIBILITY_RULE`, `PLACES_CREATE_RULE`, `PLACES_UPDATE_RULE`):
//     residências privadas (`blocked_private_residence`) e comunidades restritas
//     (`restricted_community`) seguem invisíveis a operadores/pesquisador/gerente,
//     visíveis apenas a `lideranca_comunitaria`, `coordenador` e `admin`.
//     `createRule` e `updateRule` permitem `GESTAO_OU_LIDERANCA`.
//   - `device_status` exige `OPERACAO_CAMPO` combinado às travas de `tablet_id`
//     (`DEV1_CREATE_RULE` / `DEV1_UPDATE_RULE`) em `createRule`/`updateRule`,
//     mantendo `listRule`/`viewRule` para `/painel` e `deleteRule: null`.
//   - `down` restaura exatamente as regras AUD-5 de `places` (nunca `""`) e as
//     regras originais da DEV-1 em `device_status`.
//   - Collections append-only (`manual_adjustment_events`, `print_jobs`)
//     preservam `updateRule: null` e `deleteRule: null`.
//
// Idempotente e reversível.

const CONTA_COM_PAPEL =
  '@request.auth.collectionName = "users" && @request.auth.role != ""';

const OPERACAO_CAMPO =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "operador" || ' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin")';

const GESTAO_OU_LIDERANCA =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin" || ' +
  '@request.auth.role = "lideranca_comunitaria")';

// Travas DEV-1 preservadas de 1797700000_dev1_device_status.js
const DEV1_CREATE_RULE = '@request.body.tablet_id != ""';
const DEV1_UPDATE_RULE =
  '@request.body.tablet_id:isset = false || @request.body.tablet_id = tablet_id';

// Regras AUD-5 preservadas de 1795400000_aud5_clpi_and_community_segregation.js
const VAULT_AUTHORIZED_ROLES_EXPR =
  '(@request.auth.id != "" && (@request.auth.role = "lideranca_comunitaria" || @request.auth.role = "coordenador" || @request.auth.role = "admin"))';

const CLPI_AUTHORIZED_ROLES_EXPR =
  '(@request.auth.id != "" && (@request.auth.role = "lideranca_comunitaria" || @request.auth.role = "coordenador" || @request.auth.role = "gestor" || @request.auth.role = "admin"))';

const AUD5_PLACES_VISIBILITY =
  '(public_layer_visibility != "blocked_private_residence" && public_layer_visibility != "restricted_community") || ' +
  VAULT_AUTHORIZED_ROLES_EXPR;

const BODY_HAS_CLPI_APPROVAL_EXPR =
  '(@request.body.community_approval_status = "approved" && ' +
  '@request.body.community_association_id != "" && ' +
  '@request.body.community_approved_by != "" && ' +
  '@request.body.community_approved_at != "" && ' +
  '@request.body.community_approval_record_id != "")';

const RECORD_HAS_CLPI_APPROVAL_EXPR =
  '(community_approval_status = "approved" && ' +
  'community_association_id != "" && ' +
  'community_approved_by != "" && ' +
  'community_approved_at != "" && ' +
  'community_approval_record_id != "" && ' +
  '@request.body.community_approval_status != "pending" && ' +
  '@request.body.community_approval_status != "rejected" && ' +
  '@request.body.community_approval_status != "not_required")';

const AUD5_PLACES_CREATE =
  '(@request.body.status != "active") || (' +
  CLPI_AUTHORIZED_ROLES_EXPR +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && ' +
  BODY_HAS_CLPI_APPROVAL_EXPR +
  ")";

const AUD5_PLACES_UPDATE =
  '(@request.body.status != "active" || status = "active") || (' +
  CLPI_AUTHORIZED_ROLES_EXPR +
  ' && public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && public_layer_visibility != "restricted_community"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && community_approval_status != "rejected"' +
  ' && @request.body.community_approval_status != "rejected"' +
  " && (" +
  BODY_HAS_CLPI_APPROVAL_EXPR +
  " || " +
  RECORD_HAS_CLPI_APPROVAL_EXPR +
  "))";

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
    listRule: `(${CONTA_COM_PAPEL}) && (${AUD5_PLACES_VISIBILITY})`,
    viewRule: `(${CONTA_COM_PAPEL}) && (${AUD5_PLACES_VISIBILITY})`,
    createRule: `(${GESTAO_OU_LIDERANCA}) && (${AUD5_PLACES_CREATE})`,
    updateRule: `(${GESTAO_OU_LIDERANCA}) && (${AUD5_PLACES_UPDATE})`,
  },
  device_status: {
    createRule: `(${OPERACAO_CAMPO}) && (${DEV1_CREATE_RULE})`,
    updateRule: `(${OPERACAO_CAMPO}) && (${DEV1_UPDATE_RULE})`,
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
  places: {
    listRule: AUD5_PLACES_VISIBILITY,
    viewRule: AUD5_PLACES_VISIBILITY,
    createRule: AUD5_PLACES_CREATE,
    updateRule: AUD5_PLACES_UPDATE,
  },
  device_status: {
    createRule: DEV1_CREATE_RULE,
    updateRule: DEV1_UPDATE_RULE,
  },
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

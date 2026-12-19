/// <reference path="../pb_data/types.d.ts" />

// APR-1 (defeito achado no fechamento da #323, campo B 20604, staging):
// o botão Aprovar do Painel do Gestor falhava mesmo com a gestora logada —
// PATCH `places` com `status = "active"` retornava 404 e o app logava
// "Approve requires PocketBase auth", como se fosse falta de login.
//
// Causa: a regra AUD-5 (1795400000, preservada em SEC-3 1797800000 e
// BATH-1 1798600000) exige registro CLPI completo de TODO
// `pending -> active`, inclusive atrativo comum. Reproduzido com
// PocketBase local e as migrations do repo: gestora autenticada recebe
// 404 em place comum (sem flag CLPI ou `community_approval_status =
// "not_required"`); só passa quem já tem CLPI aprovado completo. O mesmo
// vale para a criação direta como `active` (upsert do cadastro ainda não
// sincronizado), que retornava 400.
//
// Especificação existente que esta migration restaura (sem mudá-la):
// CLPI é condicional — `requires_community_approval` é a flag que "exige
// deliberação de associação comunitária" (docs/POCKETBASE_SCHEMA.md), o
// status `not_required` existe para o atrativo comum, e a camada pública
// do Hub (`filterPublicSafePlaces`) só barra `active` sem CLPI aprovado
// quando `requires_community_approval = true`. Os contratos repetem a
// condição ("quando `requires_community_approval = true`").
//
// Correção: além do caminho CLPI integralmente preservado, `active` é
// permitido a quem já tem escrita geral em `places` (gestor, coordenador,
// admin, liderança comunitária — BATH-1) quando o place NÃO requer CLPI:
//   - `requires_community_approval` não é true no registro nem no body
//     (não dá para desligar a flag no mesmo PATCH que ativa);
//   - sem associação comunitária vinculada (registro nem body) — vínculo
//     com associação implica CLPI no Hub (`requiresCommunityApproval`);
//   - `type` não é `praia_fluvial` (território comunitário, idem Hub);
//   - `community_approval_status` não é `pending` nem `rejected`
//     (deliberação em curso ou veto continuam barrando);
//   - visibilidade não é `blocked_private_residence` nem
//     `restricted_community` (registro nem body).
// Operador continua sem escrita em `places` e o gerente continua restrito
// ao PATCH parcial de `bath_cycle_minutes` do próprio fervedouro (BATH-1):
// o escopo dele não inclui `status`, então ele não aprova nada.
//
// Limite conhecido: a heurística de nome de território comunitário do Hub
// (`isCommunityTerritoryName`) não é expressável na regra do PocketBase;
// place comunitário cadastrado sem flag e sem associação segue dependendo
// do cadastro correto — igual ao comportamento anterior para `pending` e
// para a projeção pública do Hub, que também decide pela flag.
//
// Aplicar só em staging, com backup/health; produção é gate expresso de
// Rafael. Migration idempotente; down restaura exatamente as regras
// BATH-1 (1798600000).

const CLPI_AUTHORIZED_ROLES_EXPR =
  '(@request.auth.id != "" && (@request.auth.role = "lideranca_comunitaria" || @request.auth.role = "coordenador" || @request.auth.role = "gestor" || @request.auth.role = "admin"))';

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

// Caminho CLPI da AUD-5, sem alteração.
const CLPI_CREATE_CLAUSE =
  '(' +
  CLPI_AUTHORIZED_ROLES_EXPR +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && ' +
  BODY_HAS_CLPI_APPROVAL_EXPR +
  ')';

const CLPI_UPDATE_CLAUSE =
  '(' +
  CLPI_AUTHORIZED_ROLES_EXPR +
  ' && public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && public_layer_visibility != "restricted_community"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && community_approval_status != "rejected"' +
  ' && @request.body.community_approval_status != "rejected"' +
  ' && (' +
  BODY_HAS_CLPI_APPROVAL_EXPR +
  ' || ' +
  RECORD_HAS_CLPI_APPROVAL_EXPR +
  '))';

// Caminho novo: atrativo que não requer CLPI (ver cabeçalho). No update as
// guardas valem para o registro E para o body, para ninguém ativar e
// esconder o vínculo comunitário no mesmo PATCH.
const SEM_CLPI_CREATE_CLAUSE =
  '(@request.body.requires_community_approval != true' +
  ' && (@request.body.community_association_id:isset = false || @request.body.community_association_id = "")' +
  ' && @request.body.type != "praia_fluvial"' +
  ' && @request.body.community_approval_status != "pending"' +
  ' && @request.body.community_approval_status != "rejected"' +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "restricted_community")';

const SEM_CLPI_UPDATE_CLAUSE =
  '(requires_community_approval != true' +
  ' && (@request.body.requires_community_approval:isset = false || @request.body.requires_community_approval != true)' +
  ' && community_association_id = ""' +
  ' && (@request.body.community_association_id:isset = false || @request.body.community_association_id = "")' +
  ' && type != "praia_fluvial"' +
  ' && (@request.body.type:isset = false || @request.body.type != "praia_fluvial")' +
  ' && community_approval_status != "pending"' +
  ' && community_approval_status != "rejected"' +
  ' && @request.body.community_approval_status != "pending"' +
  ' && @request.body.community_approval_status != "rejected"' +
  ' && public_layer_visibility != "blocked_private_residence"' +
  ' && public_layer_visibility != "restricted_community"' +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "restricted_community")';

// Regras AUD-5 anteriores (BATH-1), restauradas no down.
const AUD5_PLACES_CREATE_ANTERIOR =
  '(@request.body.status != "active") || ' + CLPI_CREATE_CLAUSE;
const AUD5_PLACES_UPDATE_ANTERIOR =
  '(@request.body.status != "active" || status = "active") || ' +
  CLPI_UPDATE_CLAUSE;

const PLACES_CREATE_NOVO =
  '(@request.body.status != "active") || (' +
  CLPI_CREATE_CLAUSE +
  ' || ' +
  SEM_CLPI_CREATE_CLAUSE +
  ')';
const PLACES_UPDATE_NOVO =
  '(@request.body.status != "active" || status = "active") || (' +
  CLPI_UPDATE_CLAUSE +
  ' || ' +
  SEM_CLPI_UPDATE_CLAUSE +
  ')';

// Escrita geral (BATH-1): gestor/coordenador/admin/liderança; gerente só
// no escopo abaixo. Inalterada nesta migration.
const GESTAO_SEM_GERENTE =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin" || ' +
  '@request.auth.role = "lideranca_comunitaria")';

const CAMPOS_FORA_DO_ESCOPO_GERENTE = [
  "name",
  "type",
  "latitude",
  "longitude",
  "capacity_total",
  "owner_name",
  "contact_phone",
  "status",
  "description",
  "operating_hours",
  "photo_ids",
  "created_by_tablet_id",
  "created_at_v2",
  "approved_by_user_id",
  "approved_at",
  "requires_community_approval",
  "community_approval_status",
  "community_association_id",
  "community_approval_record_id",
  "community_approved_by",
  "community_approved_at",
  "public_layer_visibility",
  "ticket_pubkey",
  "payments_mode",
  "daily_rate_cents",
  "daily_rate_updated_at",
  "created",
  "updated",
  "image",
  "meal_cutoff_local",
  "gallery",
];

const SOMENTE_BATH_CYCLE_NO_BODY =
  '@request.body.bath_cycle_minutes:isset = true && ' +
  CAMPOS_FORA_DO_ESCOPO_GERENTE.map(
    (f) => `@request.body.${f}:isset = false`,
  ).join(" && ");

const GERENTE_ESCOPADO =
  '@request.auth.collectionName = "users" && ' +
  '@request.auth.role = "gerente" && ' +
  '@request.auth.place_id != "" && ' +
  "@request.auth.place_id = id && " +
  'type = "fervedouro" && (' +
  SOMENTE_BATH_CYCLE_NO_BODY +
  ")";

function aplicar(app, createClause, updateClause) {
  let places = null;
  try {
    places = app.findCollectionByNameOrId("places");
  } catch (_) {
    places = null;
  }
  if (!places) return; // collection ausente — nada a fazer
  places.createRule = `(${GESTAO_SEM_GERENTE}) && (${createClause})`;
  places.updateRule =
    `((${GESTAO_SEM_GERENTE}) || (${GERENTE_ESCOPADO})) && (${updateClause})`;
  app.save(places);
}

migrate(
  (app) => aplicar(app, PLACES_CREATE_NOVO, PLACES_UPDATE_NOVO),
  (app) =>
    aplicar(app, AUD5_PLACES_CREATE_ANTERIOR, AUD5_PLACES_UPDATE_ANTERIOR),
);

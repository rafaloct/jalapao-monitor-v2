/// <reference path="../pb_data/types.d.ts" />

// FOL-01 / Incremento 1: fundação de dados do folio (conta unificada de
// estadia) — collections `guest_folio`, `folio_charge` e `meal_order`
// conforme docs/contracts/folio.md §2–§4 (spec APPROVED no PR #317).
//
// Decisões de modelagem deste incremento:
//   - Nenhuma collection existente é alterada. O folio ancora na entidade
//     `reservations` (`res_*`) por `reservation_ref` textual, sem inventar
//     `reservation_event` canônico (decisão D1 da spec).
//   - `account_token` NUNCA é persistido em claro: a collection guarda só
//     `account_token_verifier` (hash) + `account_token_expires_at`. O token
//     é obrigatório em `kind=stay` e nulo em `kind=agency` (§2/§9); a
//     obrigatoriedade condicional é validada no domínio/comandos, pois o
//     PocketBase não expressa required condicional por campo irmão.
//   - Saldo NÃO é persistido (§1.3): é derivado de charges `posted`
//     atualmente atribuídos ao folio menos payments settled.
//   - Chaves naturais viram índices únicos parciais: um folio `open` por
//     `reservation_ref` (stay) e um por `(agency_ref, period)` (agency);
//     `folio_ref`/`charge_ref`/`order_ref` únicos (refs do cliente).
//   - Regras no padrão SEC-3: leitura só com conta com papel, escrita só
//     operação de campo, delete só superuser. Escopo por empreendimento:
//     conta vinculada a `users.place_id` só lê/escreve o próprio place;
//     coordenador/admin enxergam o território. Conta sem vínculo mantém o
//     comportamento operacional atual (tablets posto-NN ainda sem vínculo
//     não quebram), igual às demais collections pós-SEC-3.
//
// Migration idempotente e reversível (down remove as três collections).

const CONTA_COM_PAPEL =
  '@request.auth.collectionName = "users" && @request.auth.role != ""';

const OPERACAO_CAMPO =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "operador" || ' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin")';

// Escopo por place para leitura/update (campo do registro).
const ESCOPO_PLACE_REGISTRO =
  '(@request.auth.place_id = "" || @request.auth.place_id = place_id || ' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin")';

// Escopo por place para create (campo do corpo da requisição).
const ESCOPO_PLACE_CORPO =
  '(@request.auth.place_id = "" || ' +
  '@request.auth.place_id = @request.body.place_id || ' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin")';

const REGRAS = {
  listRule: `(${CONTA_COM_PAPEL}) && ${ESCOPO_PLACE_REGISTRO}`,
  viewRule: `(${CONTA_COM_PAPEL}) && ${ESCOPO_PLACE_REGISTRO}`,
  createRule: `(${OPERACAO_CAMPO}) && ${ESCOPO_PLACE_CORPO}`,
  updateRule: `(${OPERACAO_CAMPO}) && ${ESCOPO_PLACE_REGISTRO}`,
  deleteRule: null,
};

function ensureCollection(app, def) {
  let col = null;
  try {
    col = app.findCollectionByNameOrId(def.name);
  } catch (_) {
    col = null;
  }
  if (!col) {
    col = new Collection(Object.assign({ type: "base" }, REGRAS, def));
    app.save(col);
  }
  return col;
}

migrate(
  (app) => {
    // ── 1. guest_folio (§2) ────────────────────────────────────────────
    ensureCollection(app, {
      name: "guest_folio",
      fields: [
        { name: "folio_ref", type: "text", required: true, max: 64 },
        { name: "place_id", type: "text", required: true, max: 64 },
        {
          name: "kind",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["stay", "agency"],
        },
        { name: "reservation_ref", type: "text", required: false, max: 64 },
        { name: "agency_ref", type: "text", required: false, max: 64 },
        { name: "period", type: "text", required: false, max: 7 },
        { name: "room_label", type: "text", required: false, max: 40 },
        { name: "subfolios", type: "json", required: false },
        { name: "credit_limit_cents", type: "number", required: false, min: 0 },
        // Verificador (hash) do account_token — nunca o token em claro.
        { name: "account_token_verifier", type: "text", required: false, max: 128 },
        { name: "account_token_expires_at", type: "date", required: false },
        { name: "session_id", type: "text", required: true, max: 64 },
        {
          name: "state",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["open", "settled", "closed_unpaid", "transferred"],
        },
        { name: "opened_at", type: "date", required: true },
        { name: "settled_at", type: "date", required: false },
        { name: "closed_at", type: "date", required: false },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_guest_folio_folio_ref ON guest_folio (folio_ref)",
        // Chave natural stay: no máximo um folio open por estadia (§2).
        "CREATE UNIQUE INDEX idx_guest_folio_open_reservation ON guest_folio (reservation_ref) WHERE state = 'open' AND reservation_ref != ''",
        // Chave natural agency: um folio open por agência × competência (§2).
        "CREATE UNIQUE INDEX idx_guest_folio_open_agency ON guest_folio (agency_ref, period) WHERE state = 'open' AND agency_ref != ''",
        "CREATE INDEX idx_guest_folio_place_state ON guest_folio (place_id, state)",
        "CREATE INDEX idx_guest_folio_token_verifier ON guest_folio (account_token_verifier)",
      ],
    });

    // ── 2. folio_charge (§3) ───────────────────────────────────────────
    ensureCollection(app, {
      name: "folio_charge",
      fields: [
        { name: "charge_ref", type: "text", required: true, max: 64 },
        { name: "folio_ref", type: "text", required: true, max: 64 },
        { name: "place_id", type: "text", required: true, max: 64 },
        { name: "session_id", type: "text", required: true, max: 64 },
        {
          name: "kind",
          type: "select",
          required: true,
          maxSelect: 1,
          values: [
            "dinner",
            "lunch",
            "breakfast",
            "lodging",
            "service",
            "product",
            "fee",
          ],
        },
        { name: "label", type: "text", required: true, max: 80 },
        { name: "qty", type: "number", required: true, min: 1 },
        { name: "unit_amount_cents", type: "number", required: true, min: 0 },
        // Derivado pelo servidor (qty × unit_amount_cents) — §3/D5.
        { name: "amount_cents", type: "number", required: true, min: 0 },
        { name: "subfolio_ref", type: "text", required: false, max: 16 },
        { name: "service_date", type: "text", required: true, max: 10 },
        {
          name: "source",
          type: "select",
          required: true,
          maxSelect: 1,
          // tourist_qr é reservado e NÃO entra no enum v1 (§3): turista
          // nunca lança charge direto.
          values: ["app_tablet", "kitchen"],
        },
        { name: "order_ref", type: "text", required: false, max: 64 },
        {
          name: "state",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["posted", "voided"],
        },
        { name: "voided_at", type: "date", required: false },
        { name: "void_reason", type: "text", required: false, max: 300 },
        { name: "voided_by", type: "text", required: false, max: 64 },
        { name: "posted_at", type: "date", required: true },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_folio_charge_charge_ref ON folio_charge (charge_ref)",
        "CREATE INDEX idx_folio_charge_folio_state ON folio_charge (folio_ref, state)",
        "CREATE INDEX idx_folio_charge_place_date ON folio_charge (place_id, service_date)",
      ],
    });

    // ── 3. meal_order (§4) ─────────────────────────────────────────────
    ensureCollection(app, {
      name: "meal_order",
      fields: [
        { name: "order_ref", type: "text", required: true, max: 64 },
        { name: "folio_ref", type: "text", required: true, max: 64 },
        { name: "place_id", type: "text", required: true, max: 64 },
        // Nulo quando source=tourist_qr (decisão D4 da spec).
        { name: "session_id", type: "text", required: false, max: 64 },
        {
          name: "service",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["dinner", "lunch", "breakfast"],
        },
        { name: "service_date", type: "text", required: true, max: 10 },
        { name: "covers", type: "number", required: true, min: 1 },
        { name: "item_label", type: "text", required: false, max: 80 },
        { name: "unit_amount_cents", type: "number", required: false, min: 0 },
        { name: "cutoff_at", type: "date", required: true },
        { name: "notes", type: "text", required: false, max: 200 },
        {
          name: "source",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["app_tablet", "tourist_qr"],
        },
        {
          name: "state",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["placed", "confirmed", "cancelled", "fulfilled"],
        },
        { name: "placed_at", type: "date", required: true },
        { name: "confirmed_at", type: "date", required: false },
        { name: "cancelled_at", type: "date", required: false },
        { name: "fulfilled_at", type: "date", required: false },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_meal_order_order_ref ON meal_order (order_ref)",
        "CREATE INDEX idx_meal_order_folio ON meal_order (folio_ref, state)",
        // Relatório da cozinha no cutoff (§12).
        "CREATE INDEX idx_meal_order_kitchen ON meal_order (place_id, service_date, service, state)",
      ],
    });
  },
  (app) => {
    for (const name of ["meal_order", "folio_charge", "guest_folio"]) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch (_) {
      }
    }
  },
);

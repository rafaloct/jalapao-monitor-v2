/// <reference path="../pb_data/types.d.ts" />

// RES-01: loop operacional do empreendimento pousada+restaurante —
// reserva → check-in/out → recibo nao-fiscal → fechamento diario.
//
// Collections novas (espelho server-side das entidades locais do tablet):
// - `receipts`           — recibo operacional NAO-FISCAL (receipt.md, GH-85);
// - `daily_closes`       — fechamento derivado por place_id x dia civil BRT
//                          (daily-close.md, GH-88), cadeia de revisoes;
// - `close_divergences`  — declaracoes humanas registro x realidade.
// Campos novos em `reservations`: `table_label` (mesa/comanda) e `channel`
// (walk_in|agency|online|courtesy — canal da transacao do recibo).
//
// Invariantes:
// - `receipts` e `daily_closes` sao entidades mutaveis de estado
//   (void/reprint; computed→attested→superseded) — updateRule aberto como
//   `reservations`; nada se apaga (deleteRule: null).
// - `close_divergences` e append-oriented (correcao via evento corrected
//   futuro); deleteRule: null.
// - Migration idempotente: campos/collections existentes sao preservados.
//
// Limitacao conhecida: regras abertas (`""`) seguem o modelo operacional
// vigente do repositorio (baseline); o aperto de ACL e trabalho da matriz
// de acesso (#13/#19), nao desta tarefa.

function ensureField(col, field) {
  const exists = col.fields.some((f) => f.name === field.name);
  if (!exists) {
    col.fields.add(field);
  }
}

migrate(
  (app) => {
    // ── 1. reservations.table_label / channel ─────────────────────────
    const reservations = app.findCollectionByNameOrId("reservations");
    ensureField(reservations, new Field({
      name: "table_label",
      type: "text",
      required: false,
      max: 60,
    }));
    ensureField(reservations, new Field({
      name: "channel",
      type: "select",
      required: false,
      maxSelect: 1,
      values: ["walk_in", "agency", "online", "courtesy"],
    }));
    app.save(reservations);

    // ── 2. receipts ───────────────────────────────────────────────────
    let receipts = null;
    try {
      receipts = app.findCollectionByNameOrId("receipts");
    } catch (_) {
      receipts = null;
    }
    if (!receipts) {
      receipts = new Collection({
        type: "base",
        name: "receipts",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null, // anulacao e evento compensatorio, nunca delete
        fields: [
          { name: "receipt_id", type: "text", required: true, max: 64 },
          { name: "place_id", type: "text", required: true, max: 64 },
          { name: "linked_ref", type: "text", required: true, max: 80 },
          {
            name: "document_kind",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["receipt", "queue_ticket"],
          },
          { name: "receipt_number", type: "text", required: true, max: 40 },
          { name: "ticket_label", type: "text", required: false, max: 60 },
          { name: "table_label", type: "text", required: false, max: 60 },
          { name: "pax_qty", type: "number", required: true, min: 1, onlyInt: true },
          {
            name: "channel",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["walk_in", "agency", "online", "courtesy"],
          },
          {
            name: "state",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["issued", "voided"],
          },
          { name: "payment_ref", type: "text", required: false, max: 64 },
          { name: "method_ref", type: "text", required: false, max: 64 },
          {
            name: "amount_cents",
            type: "number",
            required: false,
            min: 0,
            onlyInt: true,
          },
          {
            name: "payment_state",
            type: "select",
            required: false,
            maxSelect: 1,
            values: ["settled", "refunded"],
          },
          { name: "verify_code", type: "text", required: true, max: 80 },
          {
            // FIX-PRINT-01: `required:false` — `required` do PocketBase
            // (ozzo) trata 0 como vazio e 0 e o valor da primeira via.
            name: "reprint_count",
            type: "number",
            required: false,
            min: 0,
            onlyInt: true,
          },
          { name: "issued_at", type: "date", required: true },
          { name: "issued_at_brt", type: "text", required: false, max: 20 },
          { name: "voided_at", type: "date", required: false },
          { name: "void_reason", type: "text", required: false, max: 300 },
          { name: "session_id", type: "text", required: false, max: 64 },
          { name: "device_id", type: "text", required: false, max: 80 },
        ],
        indexes: [
          "CREATE INDEX idx_receipts_place_day ON receipts (place_id, issued_at DESC)",
          "CREATE INDEX idx_receipts_linked ON receipts (linked_ref)",
          "CREATE UNIQUE INDEX idx_receipts_receipt_id ON receipts (receipt_id)",
        ],
      });
      app.save(receipts);
    }

    // ── 3. daily_closes ───────────────────────────────────────────────
    let closes = null;
    try {
      closes = app.findCollectionByNameOrId("daily_closes");
    } catch (_) {
      closes = null;
    }
    if (!closes) {
      closes = new Collection({
        type: "base",
        name: "daily_closes",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null, // revisoes superseded permanecem consultaveis
        fields: [
          { name: "close_ref", type: "text", required: true, max: 64 },
          { name: "place_id", type: "text", required: true, max: 64 },
          { name: "close_date", type: "text", required: true, max: 10 },
          {
            name: "state",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["computed", "attested", "superseded"],
          },
          { name: "revision", type: "number", required: true, min: 1, onlyInt: true },
          {
            // FIX-PRINT-01: `required:false` — `required` do PocketBase
            // (ozzo) trata 0 como vazio e o primeiro fechamento usa 0.
            name: "reopen_count",
            type: "number",
            required: false,
            min: 0,
            onlyInt: true,
          },
          {
            name: "input_mode",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["canonical", "legacy", "mixed"],
          },
          { name: "totals", type: "json", required: false },
          { name: "findings", type: "json", required: false },
          { name: "divergences", type: "json", required: false },
          { name: "event_cursor", type: "json", required: false },
          { name: "computed_at", type: "date", required: true },
          { name: "attested_at", type: "date", required: false },
          { name: "attested_by", type: "text", required: false, max: 160 },
          { name: "superseded_at", type: "date", required: false },
          { name: "superseded_by", type: "text", required: false, max: 160 },
          { name: "supersede_reason", type: "text", required: false, max: 300 },
          { name: "spec_version", type: "text", required: false, max: 16 },
        ],
        indexes: [
          "CREATE INDEX idx_daily_closes_pair ON daily_closes (place_id, close_date, revision DESC)",
        ],
      });
      app.save(closes);
    }

    // ── 4. close_divergences ──────────────────────────────────────────
    let divergences = null;
    try {
      divergences = app.findCollectionByNameOrId("close_divergences");
    } catch (_) {
      divergences = null;
    }
    if (!divergences) {
      divergences = new Collection({
        type: "base",
        name: "close_divergences",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null,
        fields: [
          { name: "dvg_ref", type: "text", required: true, max: 64 },
          { name: "close_ref", type: "text", required: true, max: 64 },
          { name: "place_id", type: "text", required: true, max: 64 },
          { name: "close_date", type: "text", required: true, max: 10 },
          {
            name: "kind",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "cash_total",
              "pax_total",
              "unrecorded_sale",
              "unrecorded_entry",
              "offline_gap",
              "late_arrival_ack",
              "other",
            ],
          },
          { name: "expected_qty", type: "number", required: false, min: 0, onlyInt: true },
          { name: "expected_cents", type: "number", required: false, min: 0, onlyInt: true },
          { name: "observed_qty", type: "number", required: false, min: 0, onlyInt: true },
          { name: "observed_cents", type: "number", required: false, min: 0, onlyInt: true },
          { name: "linked_ref", type: "text", required: false, max: 80 },
          { name: "note", type: "text", required: true, min: 3, max: 500 },
          { name: "recorded_at", type: "date", required: true },
          { name: "recorded_by", type: "text", required: false, max: 160 },
        ],
        indexes: [
          "CREATE INDEX idx_close_dvg_close ON close_divergences (close_ref)",
        ],
      });
      app.save(divergences);
    }
  },
  (app) => {
    // Down: remove so o que esta migration criou. Campos adicionados a
    // `reservations` nao sao removidos (preservacao de dados de campo).
    for (const name of ["receipts", "daily_closes", "close_divergences"]) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch (_) {
        // ja removida
      }
    }
  },
);

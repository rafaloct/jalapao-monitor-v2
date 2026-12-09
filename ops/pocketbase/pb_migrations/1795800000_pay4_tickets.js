/// <reference path="../pb_data/types.d.ts" />

// PAY-4: camada PocketBase do ticket comercial TLP1 (spec
// docs/decisions/PAGAMENTOS-ARQ-001.md, decisoes D2/D4 — nao-exclusivo,
// nunca voucher/TTS, nunca bloqueia acesso).
//
// - `places.ticket_pubkey`  — chave publica Ed25519 (base64 std, 44 chars)
//   provisionada pelo pay-api; o tablet a usa para verificar tickets
//   OFFLINE (spec §5.1) sem depender de rede.
// - `places.payments_mode`  — off|external|mp_link (espelho de UX; a fonte
//   autoritativa e o pay-api places.payments_mode).
// - `tickets`               — espelho server-side dos tickets emitidos
//   (append-only; uso e evento compensatorio, nunca delete).
// - `ticket_uses`           — eventos de verificacao/uso registrados pelos
//   tablets (outbox SYNC-01, reconciliacao offline `used_at`, spec §5.2).
//
// Migration idempotente: campos/collections existentes sao preservados.
// Regras abertas seguem o baseline operacional vigente (aperto de ACL e
// trabalho da matriz de acesso #13/#19, nao desta tarefa).

// PB JSVM exige instancia `new Field(...)` — objeto literal nao converte
// para core.Field (erro "Go type conversion error" no push).
function ensureField(col, fieldDef) {
  const exists = col.fields.some((f) => f.name === fieldDef.name);
  if (!exists) {
    col.fields.add(new Field(fieldDef));
  }
}

migrate(
  (app) => {
    // ── 1. places.ticket_pubkey / payments_mode ───────────────────────
    const places = app.findCollectionByNameOrId("places");
    ensureField(places, {
      name: "ticket_pubkey",
      type: "text",
      required: false,
      max: 128,
    });
    ensureField(places, {
      name: "payments_mode",
      type: "select",
      required: false,
      maxSelect: 1,
      values: ["off", "external", "mp_link"],
    });
    app.save(places);

    // ── 2. tickets ────────────────────────────────────────────────────
    let tickets = null;
    try {
      tickets = app.findCollectionByNameOrId("tickets");
    } catch (_) {
      tickets = null;
    }
    if (!tickets) {
      tickets = new Collection({
        type: "base",
        name: "tickets",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null, // uso e evento compensatorio, nunca delete
        fields: [
          new Field({ name: "ticket_id", type: "text", required: true, max: 32 }),
          new Field({ name: "place_id", type: "text", required: true, max: 64 }),
          new Field({ name: "order_ref", type: "text", required: false, max: 64 }),
          new Field({ name: "product", type: "text", required: true, max: 80 }),
          new Field({ name: "payload", type: "text", required: true, max: 300 }),
          new Field({ name: "signature", type: "text", required: true, max: 128 }),
          new Field({ name: "valid_until", type: "date", required: true }),
          new Field({ name: "issued_at", type: "date", required: true }),
          new Field({ name: "used_at", type: "date", required: false }),
          new Field({ name: "used_by_device", type: "text", required: false, max: 80 }),
          new Field({ name: "disclaimer", type: "text", required: false, max: 160 }),
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_tickets_ticket_id ON tickets (ticket_id)",
          "CREATE INDEX idx_tickets_place ON tickets (place_id, issued_at DESC)",
        ],
      });
      app.save(tickets);
    }

    // ── 3. ticket_uses ────────────────────────────────────────────────
    let uses = null;
    try {
      uses = app.findCollectionByNameOrId("ticket_uses");
    } catch (_) {
      uses = null;
    }
    if (!uses) {
      uses = new Collection({
        type: "base",
        name: "ticket_uses",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null, // append-only — correcao via evento futuro
        fields: [
          new Field({ name: "use_ref", type: "text", required: true, max: 64 }),
          new Field({ name: "ticket_id", type: "text", required: true, max: 32 }),
          new Field({ name: "place_id", type: "text", required: true, max: 64 }),
          new Field({ name: "payload", type: "text", required: true, max: 300 }),
          {
            name: "verification",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "valid",
              "already_used",
              "expired",
              "bad_signature",
              "not_jlpay1",
              "unknown_place",
            ],
          },
          new Field({ name: "verified_at", type: "date", required: true }),
          new Field({ name: "device_id", type: "text", required: false, max: 80 }),
          new Field({ name: "verified_offline", type: "bool", required: false }),
          new Field({ name: "note", type: "text", required: false, max: 300 }),
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_ticket_uses_ref ON ticket_uses (use_ref)",
          "CREATE INDEX idx_ticket_uses_ticket ON ticket_uses (ticket_id)",
        ],
      });
      app.save(uses);
    }
  },
  (app) => {
    // Down: remove so o que esta migration criou. Campos adicionados a
    // `places` nao sao removidos (preservacao de dados de campo).
    for (const name of ["tickets", "ticket_uses"]) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch (_) {
        // ja removida
      }
    }
  },
);

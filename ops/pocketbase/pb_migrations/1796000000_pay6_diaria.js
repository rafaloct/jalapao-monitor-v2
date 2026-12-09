/// <reference path="../pb_data/types.d.ts" />

// PAY-6: Diária — cobrança de hospedagem em PlaceReservationScreen.
// Adiciona `daily_rate_cents` em `places` (preço por noite).
// `reservations` ganha `daily_rate_cents` snapshot + `payment_ref_diaria`.
// Integração com pay-api: POST /orders module=diaria amount=rate×noites.
// Conciliacao em daily_closes (RES-01) — metodo mercado_pago vs pix_externo/dinheiro.
//
// Migration idempotente. Regras abertas (baseline operacional).
function ensureField(col, fieldDef) {
  const exists = col.fields.some((f) => f.name === fieldDef.name);
  if (!exists) {
    col.fields.add(new Field(fieldDef));
  }
}

migrate(
  (app) => {
    // ── 1. places.daily_rate_cents ────────────────────────────────────
    const places = app.findCollectionByNameOrId("places");
    ensureField(places, {
      name: "daily_rate_cents",
      type: "number",
      required: false,
    });
    ensureField(places, {
      name: "daily_rate_updated_at",
      type: "date",
      required: false,
    });
    app.save(places);

    // ── 2. reservations: snapshot da diária + payment_ref ─────────────
    const res = app.findCollectionByNameOrId("reservations");
    ensureField(res, {
      name: "daily_rate_cents",
      type: "number",
      required: false,
    });
    ensureField(res, {
      name: "nights",
      type: "number",
      required: false,
    });
    ensureField(res, {
      name: "payment_ref_diaria",
      type: "text",
      required: false,
      max: 64,
    });
    ensureField(res, {
      name: "payment_method_diaria",
      type: "select",
      required: false,
      maxSelect: 1,
      values: ["mp_link", "external", "pix_externo", "dinheiro", "outro"],
    });
    ensureField(res, {
      name: "diaria_paid_at",
      type: "date",
      required: false,
    });
    app.save(res);
  },
  (app) => {
    // Down: remove só o que esta migration adicionou (preservar dados).
    // Nao removemos campos de places/reservations para nao perder dados.
  },
);
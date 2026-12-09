/// <reference path="../pb_data/types.d.ts" />

// PAY-8b: reparo estrutural das collections criadas em janelas de crash-loop
// de migracao (mesma classe de falha documentada em 1796100000_pay5_rules_fix).
//
// Observado em staging (2026-12-15): `ticket_products` (PAY-8) e
// `menu_items`/`menu_orders` (PAY-5) existiam com rules NULL e/ou apenas o
// campo `id` — os `new Field(...)` inline do constructor de Collection nao
// sobreviveram naquelas botas, enquanto o padrao pos-criacao
// `col.fields.add(new Field(...))` + save (usado em `places` no PAY-4)
// funcionou em todas. Esta migration aplica o padrao comprovado:
//
//   1. garante a collection existir (cria vazia se ausente);
//   2. ensureField para cada campo do contrato;
//   3. regras publicas do baseline operacional.
//
// Idempotente e segura em dados existentes: nunca remove campo nem dado.

function ensureField(col, fieldDef) {
  const exists = col.fields.some((f) => f.name === fieldDef.name);
  if (!exists) {
    col.fields.add(new Field(fieldDef));
  }
}

function ensureCollection(app, name) {
  try {
    return app.findCollectionByNameOrId(name);
  } catch (_) {
    const col = new Collection({
      type: "base",
      name: name,
      listRule: "",
      viewRule: "",
      createRule: "",
      updateRule: "",
      deleteRule: null,
    });
    app.save(col);
    return app.findCollectionByNameOrId(name);
  }
}

function repairRules(col, app) {
  col.listRule = "";
  col.viewRule = "";
  col.createRule = "";
  col.updateRule = "";
  col.deleteRule = null;
}

migrate(
  (app) => {
    // ── ticket_products (PAY-8) ─────────────────────────────────────
    const tp = ensureCollection(app, "ticket_products");
    repairRules(tp, app);
    ensureField(tp, { name: "place_id", type: "text", required: true, max: 64 });
    ensureField(tp, { name: "name", type: "text", required: false, max: 120 });
    ensureField(tp, { name: "price_cents", type: "number", required: false, min: 0 });
    ensureField(tp, { name: "valid_hours", type: "number", required: false, min: 1, max: 720 });
    ensureField(tp, { name: "active", type: "bool", required: false });
    ensureField(tp, { name: "sort_order", type: "number", required: false });
    app.save(tp);

    // ── menu_items (PAY-5) ──────────────────────────────────────────
    const mi = ensureCollection(app, "menu_items");
    repairRules(mi, app);
    ensureField(mi, { name: "item_id", type: "text", required: false, max: 32 });
    ensureField(mi, { name: "place_id", type: "text", required: true, max: 64 });
    ensureField(mi, { name: "category", type: "text", required: false, max: 40 });
    ensureField(mi, { name: "name", type: "text", required: false, max: 80 });
    ensureField(mi, { name: "description", type: "text", required: false, max: 300 });
    ensureField(mi, { name: "price_cents", type: "number", required: false, min: 1 });
    ensureField(mi, { name: "photo_ids", type: "json", required: false });
    ensureField(mi, { name: "is_available", type: "bool", required: false });
    ensureField(mi, { name: "sort_order", type: "number", required: false });
    app.save(mi);

    // ── menu_orders (PAY-5) ─────────────────────────────────────────
    const mo = ensureCollection(app, "menu_orders");
    repairRules(mo, app);
    ensureField(mo, { name: "order_id", type: "text", required: false, max: 32 });
    ensureField(mo, { name: "place_id", type: "text", required: true, max: 64 });
    ensureField(mo, { name: "table_label", type: "text", required: false, max: 60 });
    ensureField(mo, { name: "items_json", type: "json", required: false });
    ensureField(mo, { name: "total_cents", type: "number", required: false });
    ensureField(mo, {
      name: "status",
      type: "select",
      required: false,
      maxSelect: 1,
      values: ["open", "paid", "cancelled", "refunded"],
    });
    ensureField(mo, { name: "payment_ref", type: "text", required: false, max: 64 });
    ensureField(mo, {
      name: "payment_method",
      type: "select",
      required: false,
      maxSelect: 1,
      values: ["mp_link", "external", "pix_externo", "dinheiro", "outro"],
    });
    ensureField(mo, { name: "notes", type: "text", required: false, max: 500 });
    ensureField(mo, { name: "paid_at", type: "date", required: false });
    ensureField(mo, { name: "device_id", type: "text", required: false, max: 80 });
    app.save(mo);
  },
  (app) => {
    // Sem down destrutivo: os campos sao aditivos e as regras metadata.
  },
);

/// <reference path="../pb_data/types.d.ts" />

// PAY-5: Cardápio — menu_items + menu_orders (app: CounterScreen restaurante).
//
// `menu_items` — itens do cardápio por place (foto, preço_centavos, categoria).
// `menu_orders` — pedidos feitos no tablet (itens + quantidades, status, payment_ref).
// Integração com pay-api: POST /orders module=cardapio (mp_link PIX split 1% ou external).
// Conciliacao via daily_closes (RES-01) — metodo mercado_pago vs pix_externo/dinheiro.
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
    // ── 1. menu_items ──────────────────────────────────────────────────
    let items = null;
    try {
      items = app.findCollectionByNameOrId("menu_items");
    } catch (_) {
      items = null;
    }
    if (!items) {
      items = new Collection({
        type: "base",
        name: "menu_items",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null,
        fields: [
          new Field({ name: "item_id", type: "text", required: true, max: 32 }),
          new Field({ name: "place_id", type: "text", required: true, max: 64 }),
          new Field({ name: "category", type: "text", required: true, max: 40 }),
          new Field({ name: "name", type: "text", required: true, max: 80 }),
          new Field({ name: "description", type: "text", required: false, max: 300 }),
          new Field({ name: "price_cents", type: "number", required: true, min: 1,  }),
          new Field({ name: "photo_ids", type: "json", required: false }),
          new Field({ name: "is_available", type: "bool", required: false }),
          new Field({ name: "sort_order", type: "number", required: false,   }),
          new Field({ name: "created_at", type: "date", required: true }),
          new Field({ name: "updated_at", type: "date", required: false }),
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_menu_items_item_id ON menu_items (item_id)",
          "CREATE INDEX idx_menu_items_place ON menu_items (place_id, category, sort_order)",
        ],
      });
      app.save(items);
    }

    // ── 2. menu_orders ────────────────────────────────────────────────
    let orders = null;
    try {
      orders = app.findCollectionByNameOrId("menu_orders");
    } catch (_) {
      orders = null;
    }
    if (!orders) {
      orders = new Collection({
        type: "base",
        name: "menu_orders",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null,
        fields: [
          new Field({ name: "order_id", type: "text", required: true, max: 32 }),
          new Field({ name: "place_id", type: "text", required: true, max: 64 }),
          new Field({ name: "table_label", type: "text", required: false, max: 60 }),
          new Field({ name: "items_json", type: "json", required: true }),
          new Field({ name: "total_cents", type: "number", required: true,   }),
          new Field({ name: "status", type: "select", required: true, maxSelect: 1, values: ["open", "paid", "cancelled", "refunded"] }),
          new Field({ name: "payment_ref", type: "text", required: false, max: 64 }),
          new Field({ name: "payment_method", type: "select", required: false, maxSelect: 1, values: ["mp_link", "external", "pix_externo", "dinheiro", "outro"] }),
          new Field({ name: "notes", type: "text", required: false, max: 500 }),
          new Field({ name: "created_at", type: "date", required: true }),
          new Field({ name: "paid_at", type: "date", required: false }),
          new Field({ name: "device_id", type: "text", required: false, max: 80 }),
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_menu_orders_order_id ON menu_orders (order_id)",
          "CREATE INDEX idx_menu_orders_place ON menu_orders (place_id, created_at DESC)",
          "CREATE INDEX idx_menu_orders_status ON menu_orders (status)",
        ],
      });
      app.save(orders);
    }
  },
  (app) => {
    for (const name of ["menu_items", "menu_orders"]) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch (_) {
      }
    }
  },
);
/// <reference path="../pb_data/types.d.ts" />

// PAY-8: catalogo de produtos de entrada (`ticket_products`) — o que um
// atrativo pode cobrar no controle de fluxo quando `payments_mode` esta
// ativo (spec docs/payments/PLANO-PAGAMENTOS-SPLIT.md §3).
//
// A cobranca de entrada e OPT-IN por place e nunca obrigatoria: place sem
// produtos ativos ou com payments_mode=off nao ve nenhuma mudanca de UX,
// e o operador sempre pode registrar a entrada sem cobranca (Dec. 099/2026
// art. 11 §2 — ticket comercial nunca bloqueia acesso).
//
// Migration idempotente: collection existente e preservada.

migrate(
  (app) => {
    let products = null;
    try {
      products = app.findCollectionByNameOrId("ticket_products");
    } catch (_) {
      products = null;
    }
    if (!products) {
      products = new Collection({
        type: "base",
        name: "ticket_products",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null, // desativar com active=false — nunca delete
        fields: [
          new Field({ name: "place_id", type: "text", required: true, max: 64 }),
          new Field({ name: "name", type: "text", required: true, max: 120 }),
          new Field({ name: "price_cents", type: "number", required: true, min: 0 }),
          new Field({ name: "valid_hours", type: "number", required: false, min: 1, max: 720 }),
          new Field({ name: "active", type: "bool", required: false }),
          new Field({ name: "sort_order", type: "number", required: false }),
        ],
        indexes: [
          "CREATE INDEX idx_ticket_products_place ON ticket_products (place_id, active)",
        ],
      });
      app.save(products);
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId("ticket_products"));
    } catch (_) {
      // ja removida
    }
  },
);

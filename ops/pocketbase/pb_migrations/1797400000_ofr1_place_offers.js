/// <reference path="../pb_data/types.d.ts" />

// OFR-01: avisos/ofertas espontâneos do operador, separados de place_events
// e de place_notice. A v1 ainda não cria offer_subscriber/WhatsApp.

migrate(
  (app) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId("place_offers");
    } catch (_) {
      col = null;
    }
    if (col) return;

    col = new Collection({
      type: "base",
      name: "place_offers",
      listRule: "",
      viewRule: "",
      createRule: "",
      updateRule: "",
      deleteRule: null,
      fields: [
        { name: "op_id", type: "text", required: true, min: 12, max: 120, hidden: true },
        { name: "place_id", type: "text", required: true, min: 15, max: 15 },
        {
          name: "category",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["meal_today", "activity", "event", "day_use", "transport", "craft", "other"],
        },
        { name: "title", type: "text", required: true, min: 1, max: 80 },
        { name: "body", type: "text", required: false, max: 280 },
        { name: "price_text", type: "text", required: false, max: 40 },
        { name: "valid_from", type: "date", required: true },
        { name: "valid_to", type: "date", required: true },
        { name: "meeting_point", type: "text", required: false, max: 80 },
        { name: "max_pax", type: "number", required: false, min: 1, onlyInt: true },
        {
          name: "contact_channel",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["on_site", "whatsapp_business", "via_guide"],
        },
        {
          name: "broadcast_channels",
          type: "select",
          required: true,
          minSelect: 1,
          maxSelect: 5,
          values: ["fila_page", "tv", "hub_feed", "guide_feed", "whatsapp_optin"],
        },
        {
          name: "origin",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["structured", "free_text"],
        },
        { name: "template_ref", type: "text", required: false, max: 80 },
        { name: "requires_min_pax", type: "number", required: false, min: 1, onlyInt: true },
        {
          name: "source_role",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["operador", "gerente", "coordenador"],
        },
        { name: "source_ref", type: "text", required: false, max: 120, hidden: true },
        {
          name: "state",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["pending_verification", "published", "revoked", "expired"],
        },
        {
          name: "verification_status",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["unverified", "verified"],
        },
        { name: "verified_by", type: "text", required: false, max: 160, hidden: true },
        { name: "notes", type: "text", required: false, max: 500, hidden: true },
        { name: "device_id", type: "text", required: true, min: 2, max: 80, hidden: true },
        {
          name: "source",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["app_tablet", "hub", "api"],
        },
        { name: "updated_at", type: "date", required: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_place_offers_op ON place_offers (op_id)",
        "CREATE INDEX idx_place_offers_place ON place_offers (place_id, state, valid_to)",
      ],
    });
    app.save(col);
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId("place_offers"));
    } catch (_) {
      // já removida
    }
  },
);

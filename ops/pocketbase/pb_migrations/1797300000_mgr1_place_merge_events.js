/// <reference path="../pb_data/types.d.ts" />

// Trilhas imutáveis da consolidação de cadastros duplicados no app do gestor.
// A operação altera place_visits/visits e arquiva o place de origem somente
// depois de registrar o início. O evento concluído nunca apaga os anteriores.

migrate(
  (app) => {
    const managerRule =
      '(@request.auth.id != "" && (@request.auth.role = "gestor" || @request.auth.role = "coordenador" || @request.auth.role = "admin") && actor_id = @request.auth.email && actor_role = @request.auth.role)';
    let col = null;
    try {
      col = app.findCollectionByNameOrId("place_merge_events");
    } catch (_) {
      col = null;
    }

    if (!col) {
      col = new Collection({
        type: "base",
        name: "place_merge_events",
        listRule: managerRule,
        viewRule: managerRule,
        createRule: managerRule,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: "operation_id", type: "text", required: true, min: 10, max: 80 },
          {
            name: "stage",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["started", "records_moved", "completed", "failed"],
          },
          { name: "source_place_id", type: "text", required: true, min: 15, max: 15 },
          { name: "source_place_name", type: "text", required: true, min: 1, max: 160 },
          { name: "target_place_id", type: "text", required: true, min: 15, max: 15 },
          { name: "target_place_name", type: "text", required: true, min: 1, max: 160 },
          { name: "counts", type: "json", required: true, maxSize: 4000 },
          { name: "reason", type: "text", required: true, min: 10, max: 500 },
          { name: "actor_id", type: "text", required: true, min: 2, max: 160 },
          {
            name: "actor_role",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["gestor", "coordenador", "admin"],
          },
          { name: "device_id", type: "text", required: true, min: 2, max: 80 },
          {
            name: "source",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["app_tablet", "hub", "api"],
          },
          { name: "error", type: "text", required: false, max: 1000 },
          { name: "occurred_at", type: "date", required: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_place_merge_stage ON place_merge_events (operation_id, stage)",
          "CREATE INDEX idx_place_merge_source ON place_merge_events (source_place_id, occurred_at DESC)",
          "CREATE INDEX idx_place_merge_target ON place_merge_events (target_place_id, occurred_at DESC)",
        ],
      });
      app.save(col);
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("place_merge_events");
      app.delete(col);
    } catch (_) {
      // já removida
    }
  },
);

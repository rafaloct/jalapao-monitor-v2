/// <reference path="../pb_data/types.d.ts" />

// EVT-1: Programação do atrativo — place_events.
//
// Motivação de campo: em baixa temporada o almoço não é garantido todo dia;
// o visitante e o operador precisam ver no painel que "hoje tem churrasco na
// pousada X", "hoje tem luau na praia do Alecrim". O gestor cadastra pelo
// tablet; o painel operacional renderiza tags glanceable no dia.
//
// `event_date` é texto YYYY-MM-DD (dia civil do atrativo, America/Sao_Paulo)
// — filtrar por dia vira igualdade de string, sem armadilha de timezone UTC.
// `kind`: refeicao | evento | trilha | aviso — ícone e cor próprios na tag.
//
// Migration idempotente. Regras abertas (baseline operacional).
migrate(
  (app) => {
    let events = null;
    try {
      events = app.findCollectionByNameOrId("place_events");
    } catch (_) {
      events = null;
    }
    if (!events) {
      events = new Collection({
        type: "base",
        name: "place_events",
        listRule: "",
        viewRule: "",
        createRule: "",
        updateRule: "",
        deleteRule: null,
        fields: [
          { name: "event_id", type: "text", required: true, max: 32 },
          { name: "place_id", type: "text", required: true, max: 64 },
          { name: "title", type: "text", required: true, max: 90 },
          {
            name: "kind",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["refeicao", "evento", "trilha", "aviso"],
          },
          { name: "event_date", type: "text", required: true, max: 10 },
          { name: "time_label", type: "text", required: false, max: 40 },
          { name: "notes", type: "text", required: false, max: 300 },
          { name: "active", type: "bool", required: false },
          { name: "created_at", type: "date", required: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_place_events_event_id ON place_events (event_id)",
          "CREATE INDEX idx_place_events_place_date ON place_events (place_id, event_date, active)",
        ],
      });
      app.save(events);
    }
  },
  (app) => {
    // down: remove a collection (rollback de ambiente descartável)
    try {
      const col = app.findCollectionByNameOrId("place_events");
      app.delete(col);
    } catch (_) {}
  },
);

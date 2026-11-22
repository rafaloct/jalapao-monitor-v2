/// <reference path="../pb_data/types.d.ts" />

// AUD-3: Collection append-only `manual_adjustment_events` para trilha imutavel
// de ajustes manuais de contagem/capacidade com motivo obrigatorio.
//
// Fundamentacao normativa verificada (docs/research/NORMAS-VERIFICADAS-JALAPAO.md):
// - Decreto Municipal de Mateiros n. 099/2026, art. 4o, paragrafo unico:
//   rastreabilidade do exercicio do poder de policia administrativo (actor_id,
//   device_id, reason, occurred_at em UTC).
// - Edital FAPT/SEPLAN n. 02/2024 (Anexo XII): baseline limpo para modelos
//   preditivos futuros (Random Forest / XGBoost), separando intervencoes manuais
//   de registros organicos.
//
// Invariantes:
// - Collection estritamente append-only (`updateRule: null`, `deleteRule: null`):
//   nenhum evento pode ser editado ou apagado via API.
// - Collections existentes (`places`, `visits`, `place_visits`, `reservations`,
//   `users`, `normative_capacities`) permanecem intocadas.
// - Migration 100% idempotente (up/down seguros).

migrate(
  (app) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId("manual_adjustment_events");
    } catch (_) {
      col = null;
    }

    if (!col) {
      col = new Collection({
        type: "base",
        name: "manual_adjustment_events",
        // Leitura aberta para o Hub territorial (mesmo modelo das demais
        // collections operacionais); escrita append-only pelos tablets de campo.
        listRule: "",
        viewRule: "",
        createRule: "",
        // Imutabilidade estrita: nunca editar ou excluir eventos de auditoria via API.
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: "idempotency_key",
            type: "text",
            required: true,
            min: 6,
            max: 120,
          },
          {
            name: "adjustment_type",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "capacity_override",
              "occupancy_recount",
              "queue_removal",
            ],
          },
          {
            name: "place_id",
            type: "text",
            required: false,
            max: 64,
          },
          {
            name: "place_name",
            type: "text",
            required: true,
            min: 1,
            max: 160,
          },
          {
            name: "target_visit_id",
            type: "text",
            required: false,
            max: 64,
          },
          {
            name: "target_group_code",
            type: "text",
            required: false,
            max: 24,
          },
          {
            name: "previous_value",
            type: "number",
            required: false,
            min: 0,
            onlyInt: true,
          },
          {
            name: "new_value",
            type: "number",
            required: false,
            min: 0,
            onlyInt: true,
          },
          {
            name: "delta",
            type: "number",
            required: false,
            onlyInt: true,
          },
          {
            name: "reason_category",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "recontagem_fisica",
              "saida_nao_registrada",
              "entrada_duplicada",
              "condicao_ambiental",
              "determinacao_fiscal",
              "outro",
            ],
          },
          {
            name: "reason",
            type: "text",
            required: true,
            min: 5,
            max: 500,
          },
          {
            name: "actor_id",
            type: "text",
            required: true,
            min: 2,
            max: 160,
          },
          {
            name: "actor_role",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["operador", "gestor", "coordenador", "admin", "fiscal"],
          },
          {
            name: "device_id",
            type: "text",
            required: true,
            min: 2,
            max: 80,
          },
          {
            name: "source",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["app_tablet", "hub", "api"],
          },
          {
            name: "occurred_at",
            type: "date",
            required: true,
          },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_manual_adj_idempotency ON manual_adjustment_events (idempotency_key)",
          "CREATE INDEX idx_manual_adj_occurred_at ON manual_adjustment_events (occurred_at DESC)",
          "CREATE INDEX idx_manual_adj_place ON manual_adjustment_events (place_id, occurred_at DESC)",
        ],
      });
      app.save(col);
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("manual_adjustment_events");
      app.delete(col);
    } catch (_) {
      // ja removida
    }
  },
);

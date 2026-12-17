/// <reference path="../pb_data/types.d.ts" />

// ENT-4 (#206 / #215): campo opcional `place_id` em `visits` e `device_status`.
//
// 1. `visits.place_id`: novos registros do fervedouro passam a gravar o ID
//    canônico do atrativo em `places`, evitando quebra silenciosa caso o nome
//    (`atrativo`) mude ou passe por consolidação MGR-1. Registros legados
//    anteriores continuam resolvidos por nome sem necessidade de migração.
// 2. `device_status.place_id`: o heartbeat do tablet informa qual atrativo
//    está selecionado no posto (`activeSessionPlaceId`), permitindo ao painel
//    e à exportação de pesquisa distinguir "posto ativo com zero visitas" de
//    "hora/dia sem tablet ativo (lacuna de medição)".
//
// Invariantes:
// - Ambos os campos são opcionais (`required: false`) e curtos (`max: 64`).
// - Nenhum dado pessoal é adicionado; `place_id` é ID de cadastro público.
// - Idempotente (up/down seguros); preserva regras SEC-3 existentes.

migrate(
  (app) => {
    for (const name of ["visits", "device_status"]) {
      let col = null;
      try {
        col = app.findCollectionByNameOrId(name);
      } catch (_) {
        col = null;
      }
      if (!col) continue;

      if (!col.fields.getByName("place_id")) {
        col.fields.add(
          new Field({
            name: "place_id",
            type: "text",
            required: false,
            min: 0,
            max: 64,
          }),
        );
      }

      const idxName = `idx_${name}_place_id`;
      const indexes = Array.isArray(col.indexes) ? col.indexes.slice() : [];
      if (!indexes.some((ix) => ix.indexOf("place_id") !== -1)) {
        indexes.push(`CREATE INDEX ${idxName} ON ${name} (place_id)`);
        col.indexes = indexes;
      }

      app.save(col);
    }
  },
  (app) => {
    for (const name of ["visits", "device_status"]) {
      try {
        const col = app.findCollectionByNameOrId(name);
        if (!col) continue;

        if (Array.isArray(col.indexes)) {
          col.indexes = col.indexes.filter(
            (ix) => ix.indexOf("place_id") === -1,
          );
        }
        if (col.fields.getByName("place_id")) {
          col.fields.removeByName("place_id");
        }

        app.save(col);
      } catch (_) {}
    }
  },
);

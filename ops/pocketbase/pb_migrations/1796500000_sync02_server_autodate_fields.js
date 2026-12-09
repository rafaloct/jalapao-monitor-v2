/// <reference path="../pb_data/types.d.ts" />

// SYNC-02: timestamps de servidor (`created`/`updated`) nas collections de
// campo usadas pela outbox transacional.
//
// Causa raiz: o snapshot original omitia os campos autodate opcionais do
// PocketBase v0.23+ em `places`, `visits`, `place_visits` e `reservations`.
// O SyncSink já lê `updated`/`created` para medir `server_received_at` no ACK
// (freshness SEC-01), mas sem esses campos a métrica ficava sempre nula.
// `places.created_at_v2` continua existindo como timestamp de cadastro
// preenchido pelo app; ele não substitui timestamp de recebimento/escrita no
// servidor.
//
// Migration estritamente aditiva e idempotente. Registros antigos podem ficar
// com os campos vazios até a próxima escrita; o app trata timestamp vazio como
// ausente. Nenhum dado existente é reescrito.

function ensureAutodate(col, name, onCreate, onUpdate) {
  if (!col.fields.getByName(name)) {
    col.fields.add(
      new Field({
        name: name,
        type: "autodate",
        required: false,
        system: true,
        onCreate: onCreate,
        onUpdate: onUpdate,
      }),
    );
  }
}

migrate(
  (app) => {
    for (const name of ["places", "visits", "place_visits", "reservations"]) {
      let col = null;
      try {
        col = app.findCollectionByNameOrId(name);
      } catch (_) {
        col = null;
      }
      if (!col) continue;
      ensureAutodate(col, "created", true, false);
      ensureAutodate(col, "updated", true, true);
      app.save(col);
    }
  },
  (app) => {
    // Down intencionalmente não destrutivo: remover colunas apagaria auditoria
    // de servidor já preenchida. A migration é aditiva e inócua quando não usada.
  },
);

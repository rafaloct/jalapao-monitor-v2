/// <reference path="../pb_data/types.d.ts" />

// MULTI-01: status `removido` em visits (fervedouro legado).
//
// Antes, remover um grupo da fila apagava o registro só no tablet; se ele
// já tinha subido, ficava `fila` para sempre no servidor (fila fantasma no
// Hub). Com vários tablets por local (decisão 2026-12-11) o colega baixaria
// o fantasma de volta. Agora o tablet envia `status=removido` e todos
// (tablets e Hub) o ignoram. Compatível: só acrescenta um valor ao select.
//
// Idempotente.
migrate(
  (app) => {
    let visits = null;
    try {
      visits = app.findCollectionByNameOrId("visits");
    } catch (_) {
      return;
    }
    const status = visits.fields.getByName("status");
    if (!status || status.type() !== "select") return;
    const values = [...status.values];
    if (!values.includes("removido")) {
      values.push("removido");
      status.values = values;
      app.save(visits);
    }
  },
  (app) => {
    try {
      const visits = app.findCollectionByNameOrId("visits");
      const status = visits.fields.getByName("status");
      if (status && status.type() === "select") {
        status.values = [...status.values].filter((v) => v !== "removido");
        app.save(visits);
      }
    } catch (_) {}
  },
);

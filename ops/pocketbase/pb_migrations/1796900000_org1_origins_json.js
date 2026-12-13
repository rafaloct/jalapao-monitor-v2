/// <reference path="../pb_data/types.d.ts" />

// ORG-1: origem do turista por lista oficial + grupos mistos.
//
// `origins` (json) guarda as parcelas do grupo:
//   [{kind: "municipio"|"uf"|"pais"|"nao_informado",
//     code: "<IBGE 7 | UF | ISO-3166 alfa-2 | ''>",
//     label: "Palmas – TO", pax: 3}, ...]
// A soma de `pax` é igual a `pax_qty` do registro (o app ajusta ao enviar).
// `origin_city` continua com o resumo legível (compatibilidade com Hub e
// registros antigos de texto livre).
//
// Antes da migration o PocketBase ignora a chave desconhecida — nada quebra.
// Idempotente; usa FieldsList.add (ver 1796700000_img1).
migrate(
  (app) => {
    for (const name of ["visits", "place_visits", "reservations"]) {
      let col = null;
      try {
        col = app.findCollectionByNameOrId(name);
      } catch (_) {
        col = null;
      }
      if (!col || col.fields.getByName("origins")) continue;
      col.fields.add(new JSONField({ name: "origins", required: false, maxSize: 20000 }));
      app.save(col);
    }
  },
  (app) => {
    for (const name of ["visits", "place_visits", "reservations"]) {
      try {
        const col = app.findCollectionByNameOrId(name);
        if (col.fields.getByName("origins")) {
          col.fields.removeByName("origins");
          app.save(col);
        }
      } catch (_) {}
    }
  },
);

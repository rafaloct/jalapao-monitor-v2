/// <reference path="../pb_data/types.d.ts" />

// FOL-01 / Incremento 3: cutoff de refeição configurável por place.
// Adiciona `meal_cutoff_local` em `places` (docs/contracts/folio.md
// §4/§6.8): horário local `HH:mm` America/Sao_Paulo até o qual
// `order.place` é aceito para o `service_date`. Campo opcional —
// vazio/ausente significa o default da spec, "16:00" BRT; o
// `cutoff_at` derivado é gravado em cada `meal_order` no ato do
// pedido, então mudar a config não reescreve pedidos existentes.
//
// Única alteração em collection existente neste incremento, com
// necessidade demonstrada: a spec nomeia a config como dado do place
// ("config meal_cutoff_local do place_id"), e sem coluna não há onde
// o gerente a configure nem de onde os tablets a sincronizem. As
// collections do folio (inc. 1) não mudam: `meal_order` já nasce com
// todos os campos do §4.
//
// Migration idempotente; down não remove o campo (preservar config).

function ensureField(col, fieldDef) {
  const exists = col.fields.some((f) => f.name === fieldDef.name);
  if (!exists) {
    col.fields.add(new Field(fieldDef));
  }
}

migrate(
  (app) => {
    const places = app.findCollectionByNameOrId("places");
    ensureField(places, {
      name: "meal_cutoff_local",
      type: "text",
      required: false,
      max: 5,
      // HH:mm 24h; vazio = default "16:00" (validado também no cliente).
      pattern: "^(([01][0-9]|2[0-3]):[0-5][0-9])?$",
    });
    app.save(places);
  },
  (app) => {
    // Down: não removemos o campo para não perder a config do place.
  },
);

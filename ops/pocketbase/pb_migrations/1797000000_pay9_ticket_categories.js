/// <reference path="../pb_data/types.d.ts" />

// PAY-9: categorias de ingresso no catálogo (`ticket_products`).
//
// `category` (select): inteira | meia | isento | pacote. Registros antigos
// recebem `inteira` (backfill abaixo); o app também lê vazio como `inteira`,
// então APKs antigos e registros criados antes do deploy continuam válidos.
// `exemption_reason` (texto curto, opcional): motivo da isenção definido pelo
// próprio local ("criança até 6 anos", "morador", "condutor credenciado") —
// nada fixo no código; idades e valores são editáveis por local.
//
// A regra "isento ⇒ preço 0" é validada no app (CatalogAdminService) e o
// pay-api nunca cria pedido para total zero. Ingresso ≠ visitante: a
// contagem de pax segue independente da venda, e a cobrança continua
// opcional e posterior ao registro da entrada (Dec. 099/2026 art. 11 §2).
//
// Padrão `col.fields.add(new Field(...))` + save (comprovado no PAY-8b).
// Idempotente: campos já existentes são preservados; o backfill só toca
// registros sem categoria.
migrate(
  (app) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId("ticket_products");
    } catch (_) {
      col = null;
    }
    if (!col) return; // 1796300000 ainda não aplicada — nada a fazer

    let changed = false;
    if (!col.fields.getByName("category")) {
      col.fields.add(
        new Field({
          name: "category",
          type: "select",
          required: false,
          maxSelect: 1,
          values: ["inteira", "meia", "isento", "pacote"],
        }),
      );
      changed = true;
    }
    if (!col.fields.getByName("exemption_reason")) {
      col.fields.add(
        new Field({
          name: "exemption_reason",
          type: "text",
          required: false,
          max: 120,
        }),
      );
      changed = true;
    }
    if (changed) app.save(col);

    // Backfill: registros antigos sem categoria viram `inteira`.
    const pending = app.findRecordsByFilter(
      "ticket_products",
      "category = ''",
      "",
      0,
      0,
    );
    for (const rec of pending) {
      rec.set("category", "inteira");
      app.save(rec);
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("ticket_products");
      let changed = false;
      for (const name of ["category", "exemption_reason"]) {
        if (col.fields.getByName(name)) {
          col.fields.removeByName(name);
          changed = true;
        }
      }
      if (changed) app.save(col);
    } catch (_) {
      // collection ausente — nada a desfazer
    }
  },
);

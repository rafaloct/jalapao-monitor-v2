/// <reference path="../pb_data/types.d.ts" />

// LGPD-9 / issue #13: reemissão do token `/conta` para estadia >24h.
// Adiciona `account_token_issued_at` em `guest_folio`
// (docs/contracts/folio.md §2/§9): instante de emissão do token
// vigente — gravado na abertura e a cada reemissão do operador, que
// troca `account_token_verifier` (revoga o anterior) e renova
// `account_token_expires_at` para emissão + 24h. O Hub ancora o teto
// de 24h neste campo; folio legado sem ele só vale até
// `opened_at + 24h`, e `issued_at` inválido é fail-closed.
//
// Campo opcional de propósito: legado nasce vazio (sem backfill —
// inventar emissão estenderia token velho) e agência nunca tem token.
// O token em claro continua fora do servidor: só verificador + datas.
//
// Migration idempotente e tolerante a collection ausente; down remove
// o campo (reemitidos voltam à âncora `opened_at` — fail-closed).
// NÃO aplicada por este PR em staging/produção: deploy da migration é
// gate separado; até lá o Hub trata todo folio como legado.

function ensureField(col, fieldDef) {
  const exists = col.fields.some((f) => f.name === fieldDef.name);
  if (!exists) {
    col.fields.add(new Field(fieldDef));
  }
}

migrate(
  (app) => {
    let folio;
    try {
      folio = app.findCollectionByNameOrId("guest_folio");
    } catch (_) {
      return; // collection ainda não existe neste ambiente
    }
    ensureField(folio, {
      name: "account_token_issued_at",
      type: "date",
      required: false,
    });
    app.save(folio);
  },
  (app) => {
    let folio;
    try {
      folio = app.findCollectionByNameOrId("guest_folio");
    } catch (_) {
      return;
    }
    if (folio.fields.getByName("account_token_issued_at")) {
      folio.fields.removeByName("account_token_issued_at");
      app.save(folio);
    }
  },
);

/// <reference path="../pb_data/types.d.ts" />

// FOL-01 / Incremento 4: settlement do folio (docs/contracts/folio.md §5,
// §10, §11). O acerto é o `payment` já contratado
// (payment-print-events.md §2/§5) com `linked_ref=fol_*` — nenhum comando
// de pagamento novo, nenhuma entidade `folio_settlement`.
//
// Por que uma collection `payments` nova (e não o pagamento embutido no
// recibo): o recibo guarda UMA parcela por documento
// (`payment_ref`/`payment_state` settled|refunded) com idempotência por
// `linked_ref` — não expressa pagamento misto (N payments por folio),
// nem o estado `authorized` do ciclo deferred (`agency_invoice` em
// lote). A entidade `payment` do contrato nunca teve collection; esta
// migration materializa a entidade existente, sem alterar o contrato.
//
// Alterações em collections existentes, com necessidade demonstrada:
//   - `receipts.document_kind` e `print_jobs.document_kind` ganham
//     `folio_statement` (adendo D3 da spec, §10): sem o valor no select,
//     o extrato numerado da série F e seu job de impressão são
//     rejeitados pelo PocketBase. Nenhum campo novo, nenhuma regra nova.
//
// Regras da `payments` no padrão SEC-3 do folio (1798000000): leitura só
// com conta com papel, escrita só operação de campo, escopo por
// `place_id` quando a conta é vinculada, delete só superuser (nada se
// apaga — void/refund são transições de estado).
//
// Migration idempotente. Down não remove `payments` nem o valor do
// select: trilha de dinheiro e documentos emitidos são preservados.

const CONTA_COM_PAPEL =
  '@request.auth.collectionName = "users" && @request.auth.role != ""';

const OPERACAO_CAMPO =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "operador" || ' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin")';

const ESCOPO_PLACE_REGISTRO =
  '(@request.auth.place_id = "" || @request.auth.place_id = place_id || ' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin")';

const ESCOPO_PLACE_CORPO =
  '(@request.auth.place_id = "" || ' +
  '@request.auth.place_id = @request.body.place_id || ' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin")';

function ensureSelectValue(app, collectionName, fieldName, value) {
  let col = null;
  try {
    col = app.findCollectionByNameOrId(collectionName);
  } catch (_) {
    col = null;
  }
  if (!col) return;
  const field = col.fields.getByName(fieldName);
  if (field && !field.values.includes(value)) {
    field.values = [...field.values, value];
    app.save(col);
  }
}

migrate(
  (app) => {
    // ── 1. payments (payment-print-events.md §2) ─────────────────────
    let payments = null;
    try {
      payments = app.findCollectionByNameOrId("payments");
    } catch (_) {
      payments = null;
    }
    if (!payments) {
      payments = new Collection({
        type: "base",
        name: "payments",
        listRule: `(${CONTA_COM_PAPEL}) && ${ESCOPO_PLACE_REGISTRO}`,
        viewRule: `(${CONTA_COM_PAPEL}) && ${ESCOPO_PLACE_REGISTRO}`,
        createRule: `(${OPERACAO_CAMPO}) && ${ESCOPO_PLACE_CORPO}`,
        updateRule: `(${OPERACAO_CAMPO}) && ${ESCOPO_PLACE_REGISTRO}`,
        deleteRule: null, // void/refund são transições, nunca delete
        fields: [
          { name: "payment_ref", type: "text", required: true, max: 64 },
          { name: "place_id", type: "text", required: true, max: 64 },
          { name: "session_id", type: "text", required: true, max: 64 },
          // Transação de origem; no settlement do folio é `fol_*` (§5).
          { name: "linked_ref", type: "text", required: true, max: 80 },
          { name: "method_ref", type: "text", required: true, max: 64 },
          {
            name: "amount_cents",
            type: "number",
            required: true,
            min: 1,
            onlyInt: true,
          },
          { name: "currency", type: "text", required: false, max: 3 },
          {
            name: "channel",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["walk_in", "agency", "online"],
          },
          {
            name: "state",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["authorized", "settled", "refunded", "voided"],
          },
          {
            // required:false — 0 é o valor legítimo sem estorno
            // (validador required do PocketBase trata 0 como vazio).
            name: "refunded_amount_cents",
            type: "number",
            required: false,
            min: 0,
            onlyInt: true,
          },
          { name: "authorized_at", type: "date", required: true },
          { name: "settled_at", type: "date", required: false },
          { name: "refunded_at", type: "date", required: false },
          { name: "voided_at", type: "date", required: false },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_payments_payment_ref ON payments (payment_ref)",
          "CREATE INDEX idx_payments_linked ON payments (linked_ref)",
          "CREATE INDEX idx_payments_place_settled ON payments (place_id, settled_at)",
        ],
      });
      app.save(payments);
    }

    // ── 2. document_kind folio_statement (folio.md §10/D3) ───────────
    ensureSelectValue(app, "receipts", "document_kind", "folio_statement");
    ensureSelectValue(app, "print_jobs", "document_kind", "folio_statement");
  },
  (app) => {
    // Down: preservar trilha de dinheiro e documentos já emitidos.
  },
);

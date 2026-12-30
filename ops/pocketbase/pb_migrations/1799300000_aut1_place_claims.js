/// <reference path="../pb_data/types.d.ts" />

// AUT-1 — autocadastro do atrativo (captação automatizada).
//
// Dono entra com conta PocketBase (Google OAuth quando o provedor estiver
// habilitado no PB, ou e-mail/senha), reivindica um perfil existente ou
// cria um novo. A reivindicação nasce `pending` em `place_claims`; place
// novo nasce `pending`; o vínculo conta↔place (`users.place_id`) e a
// chave trial só são emitidos na aprovação da gestão — autocadastro nunca
// aprova sozinho nem captura perfil alheio.
//
// Checkout acumulado TrioVia é o padrão de quem entra por aqui:
// `payout_method=triovia_checkout`, repasse 7/15/30d a 2,5%/1,75%/1%
// (decisão 2026-12-20, substitui o 1% líquido). Seller próprio é ato
// posterior, fora desta fatia.
//
// Escrita só pela conta de serviço do Hub e gestão; dono lê a própria
// reivindicação. Delete: ninguém. Idempotente. Aplicar em
// staging/produção é gate do mantenedor; esta migration só entra no repo.

const GESTAO =
  '@request.auth.collectionName = "users" && ' +
  '(@request.auth.role = "admin" || @request.auth.role = "coordenador" || @request.auth.role = "gestor")';

const SERVICO =
  '(@request.auth.collectionName = "users" && ' +
  '@request.auth.email = "hub-servico@jalapao-monitor.invalid")';

migrate(
  (app) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId("place_claims");
    } catch (_) {
      col = null;
    }
    if (!col) {
      col = new Collection({
        type: "base",
        name: "place_claims",
        listRule: `(${GESTAO}) || ${SERVICO} || (@request.auth.collectionName = "users" && user_id = @request.auth.id)`,
        viewRule: `(${GESTAO}) || ${SERVICO} || (@request.auth.collectionName = "users" && user_id = @request.auth.id)`,
        createRule: `(${GESTAO}) || ${SERVICO}`,
        updateRule: `(${GESTAO}) || ${SERVICO}`,
        deleteRule: null,
        fields: [
          { name: "user_id", type: "text", required: true, min: 1, max: 64 },
          { name: "place_id", type: "text", required: true, min: 1, max: 64 },
          {
            name: "mode",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["claim_existing", "create_new"],
          },
          {
            name: "status",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["pending", "approved", "rejected"],
          },
          { name: "owner_name", type: "text", required: true, min: 1, max: 120 },
          // WhatsApp normalizado (só dígitos com DDI) — contato de verificação.
          { name: "whatsapp", type: "text", required: true, min: 12, max: 13 },
          {
            name: "declared_role",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["proprietario", "gerente", "familia", "outro"],
          },
          // Sinais anti-fraude para quem revisa (ex.: email_unverified).
          { name: "flags", type: "text", required: false, max: 255 },
          {
            name: "payout_method",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["triovia_checkout", "own_seller"],
          },
          { name: "payout_term_days", type: "number", required: true, min: 7, max: 30 },
          // Prefixo da chave trial emitida na aprovação (nunca a chave).
          { name: "trial_key_prefix", type: "text", required: false, max: 4 },
          { name: "reviewed_by", type: "text", required: false, max: 64 },
          { name: "reviewed_at", type: "date", required: false },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE INDEX idx_place_claims_user_status ON place_claims (user_id, status)",
          "CREATE INDEX idx_place_claims_place_status ON place_claims (place_id, status)",
        ],
      });
      app.save(col);
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("place_claims");
      app.delete(col);
    } catch (_) {
      // já removida
    }
  },
);

/// <reference path="../pb_data/types.d.ts" />

// ACT-1 — chave de ativação trial/demo (docs/operations/ATIVACAO_CHAVE_TRIAL.md).
//
// Objetivo: o atrativo instala o app pela Play Store (faixa de teste),
// entra com a conta dele e digita uma chave curta entregue pela TrioVia
// (demo day/presencial/WhatsApp). A chave vincula a conta ao place em
// período de teste, com expiração, limite de aparelhos e revogação —
// sem instalar MDM manualmente no local para o primeiro contato.
//
// Schema (nenhuma chave em claro, nunca):
//   1. `activation_keys` — só `key_hash` (sha256 ou HMAC com pepper do
//      ambiente do Hub) + `key_prefix` de suporte. Gestão (criar,
//      revogar) só `admin`/`coordenador`; a conta de serviço do Hub
//      (e-mail exato, precedente 1797600000/1798300000) só LÊ para o
//      resgate server-side. Cliente/operador não lista chaves.
//   2. `activation_redemptions` — vínculo conta+aparelho+place do
//      trial, com `trial_expires_at`. Escrita só pela conta de serviço
//      (resgate no Hub) e gestão; leitura da própria conta permitida
//      para o app mostrar "teste até dd/mm".
//   3. `activation_events` — auditoria append-only (criada, resgatada,
//      negada, revogada) sem chave/hash completo: só prefixo + motivo.
//
// Delete pela API: ninguém (`deleteRule: null`) — revogação é status,
// eliminação segue a política de retenção. Idempotente. Aplicar em
// staging/produção é gate do mantenedor; esta migration só entra no repo.

const GESTAO =
  '@request.auth.collectionName = "users" && ' +
  '(@request.auth.role = "admin" || @request.auth.role = "coordenador")';

const SERVICO =
  '(@request.auth.collectionName = "users" && ' +
  '@request.auth.email = "hub-servico@jalapao-monitor.invalid")';

function existe(app, name) {
  try {
    return app.findCollectionByNameOrId(name);
  } catch (_) {
    return null;
  }
}

function criarActivationKeys(app) {
  if (existe(app, "activation_keys")) return;
  const col = new Collection({
    type: "base",
    name: "activation_keys",
    // Gestão gerencia; serviço só lê (resgate). Operador/anônimo: nada.
    listRule: `(${GESTAO}) || ${SERVICO}`,
    viewRule: `(${GESTAO}) || ${SERVICO}`,
    createRule: GESTAO,
    updateRule: GESTAO,
    deleteRule: null,
    fields: [
      // sha256/HMAC hex da chave normalizada. A chave em claro só
      // existe no momento da geração (CLI/painel) e na mão do atrativo.
      { name: "key_hash", type: "text", required: true, min: 64, max: 64 },
      {
        name: "hash_alg",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["sha256", "hmac-sha256"],
      },
      // 4 primeiros símbolos: suporte/auditoria sem revelar a chave.
      { name: "key_prefix", type: "text", required: true, min: 4, max: 4 },
      // Rótulo humano: "Demo day Palmas — Fervedouro X".
      { name: "label", type: "text", required: true, min: 1, max: 160 },
      { name: "place_id", type: "text", required: true, min: 1, max: 64 },
      {
        name: "plan",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["trial", "demo"],
      },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["active", "revoked"],
      },
      // Limites do trial: aparelhos simultâneos e dias a partir do resgate.
      { name: "max_devices", type: "number", required: true, min: 1, max: 50 },
      { name: "trial_days", type: "number", required: true, min: 1, max: 365 },
      // Teto absoluto: chave não resgatada morre aqui.
      { name: "expires_at", type: "date", required: true },
      { name: "revoked_at", type: "date", required: false },
      { name: "created_by", type: "text", required: false, max: 64 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_activation_keys_hash ON activation_keys (key_hash)",
      "CREATE INDEX idx_activation_keys_place_status ON activation_keys (place_id, status)",
      "CREATE INDEX idx_activation_keys_prefix ON activation_keys (key_prefix)",
    ],
  });
  app.save(col);
}

function criarActivationRedemptions(app) {
  if (existe(app, "activation_redemptions")) return;
  const col = new Collection({
    type: "base",
    name: "activation_redemptions",
    // Própria conta lê o seu trial; gestão e serviço leem tudo.
    listRule: `(${GESTAO}) || ${SERVICO} || (@request.auth.collectionName = "users" && user_id = @request.auth.id)`,
    viewRule: `(${GESTAO}) || ${SERVICO} || (@request.auth.collectionName = "users" && user_id = @request.auth.id)`,
    // Resgate nasce só no servidor do Hub (conta de serviço) ou gestão.
    createRule: `(${GESTAO}) || ${SERVICO}`,
    updateRule: `(${GESTAO}) || ${SERVICO}`,
    deleteRule: null,
    fields: [
      { name: "key_id", type: "text", required: true, min: 1, max: 64 },
      { name: "user_id", type: "text", required: true, min: 1, max: 64 },
      { name: "place_id", type: "text", required: true, min: 1, max: 64 },
      // Rótulo do aparelho dado pelo app ("celular-demo", "tablet-posto"):
      // nunca IMEI/serial — idempotência é por conta+rótulo.
      { name: "device_label", type: "text", required: true, min: 1, max: 64 },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["active", "revoked"],
      },
      { name: "redeemed_at", type: "date", required: true },
      { name: "trial_expires_at", type: "date", required: true },
      { name: "last_seen_at", type: "date", required: false },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_activation_redemptions_key ON activation_redemptions (key_id, status)",
      "CREATE INDEX idx_activation_redemptions_user ON activation_redemptions (user_id, status)",
      "CREATE UNIQUE INDEX idx_activation_redemptions_idem ON activation_redemptions (key_id, user_id, device_label)",
    ],
  });
  app.save(col);
}

function criarActivationEvents(app) {
  if (existe(app, "activation_events")) return;
  const col = new Collection({
    type: "base",
    name: "activation_events",
    listRule: GESTAO,
    viewRule: GESTAO,
    createRule: `(${GESTAO}) || ${SERVICO}`,
    updateRule: null, // append-only
    deleteRule: null,
    fields: [
      {
        name: "event",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["created", "redeemed", "denied", "revoked", "expired"],
      },
      { name: "key_prefix", type: "text", required: false, max: 4 },
      { name: "key_id", type: "text", required: false, max: 64 },
      { name: "place_id", type: "text", required: false, max: 64 },
      { name: "user_id", type: "text", required: false, max: 64 },
      // Motivo interno da negação (nunca devolvido ao cliente).
      { name: "reason", type: "text", required: false, max: 64 },
      { name: "actor", type: "text", required: false, max: 64 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_activation_events_prefix ON activation_events (key_prefix, created)",
      "CREATE INDEX idx_activation_events_place ON activation_events (place_id, created)",
    ],
  });
  app.save(col);
}

migrate(
  (app) => {
    criarActivationKeys(app);
    criarActivationRedemptions(app);
    criarActivationEvents(app);
  },
  (app) => {
    // Down destrutivo: só com backup e antes de qualquer chave real —
    // o caminho normal é revogar (status), não rollback.
    for (const name of [
      "activation_events",
      "activation_redemptions",
      "activation_keys",
    ]) {
      const col = existe(app, name);
      if (col) app.delete(col);
    }
  },
);

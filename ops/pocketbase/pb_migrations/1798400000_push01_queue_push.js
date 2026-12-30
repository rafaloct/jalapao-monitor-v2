/// <reference path="../pb_data/types.d.ts" />

// PUSH-01 (#324): inscrições de Web Push da fila do turista + claims de
// envio idempotente.
//
// O que guarda (mínimo, sem PII):
//   - `queue_push_subscriptions`: endpoint do serviço de push, chaves do
//     navegador (p256dh/auth), idioma e o `queue_token` SOMENTE hasheado
//     (SHA-256 hex) — o token em claro nunca é persistido aqui. Sem nome,
//     sem código do grupo, sem atrativo.
//   - `queue_push_deliveries`: um registro por evento já reivindicado
//     (`event_key` único = inscrição + token hasheado + tipo + dia BRT).
//     É o índice único que garante "um push por evento de chamada" mesmo
//     com varreduras concorrentes. Retenção curta (o Hub poda > 2 dias).
//
// Quem pode: SOMENTE a conta de serviço do Hub (`hub-servico@…`, papel
// `pesquisador`, criada por `ops/pocketbase/criar-contas.py --servico`).
// Turista nunca fala com o PocketBase: ele fala com as rotas
// `/api/fila/push` do Hub, que escrevem com o token da conta de serviço.
// Anônimo, posto, gestor e demais papéis não listam nem escrevem —
// endpoint de push é dado do aparelho do turista.
//
// Aplicar esta migration NÃO ativa o push: sem VAPID_PUBLIC_KEY /
// VAPID_PRIVATE_KEY / VAPID_SUBJECT no Hub, as rotas degradam para o
// comportamento anterior. Chaves de produção são ação humana (#324).

const HUB_SERVICO =
  '@request.auth.collectionName = "users" && ' +
  '@request.auth.role = "pesquisador" && ' +
  '@request.auth.email ~ "hub-servico@"';

migrate(
  (app) => {
    let subs = null;
    try {
      subs = app.findCollectionByNameOrId("queue_push_subscriptions");
    } catch (_) {
      subs = null;
    }
    if (!subs) {
      subs = new Collection({
        type: "base",
        name: "queue_push_subscriptions",
        listRule: HUB_SERVICO,
        viewRule: HUB_SERVICO,
        createRule: HUB_SERVICO,
        updateRule: HUB_SERVICO,
        deleteRule: HUB_SERVICO,
        fields: [
          { name: "endpoint", type: "text", required: true, min: 1, max: 2048 },
          {
            name: "endpoint_hash",
            type: "text",
            required: true,
            min: 64,
            max: 64,
            pattern: "^[a-f0-9]{64}$",
          },
          { name: "p256dh", type: "text", required: true, min: 1, max: 256 },
          { name: "auth", type: "text", required: true, min: 1, max: 128 },
          {
            name: "queue_token_hash",
            type: "text",
            required: true,
            min: 64,
            max: 64,
            pattern: "^[a-f0-9]{64}$",
          },
          {
            name: "lang",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["pt", "en", "es"],
          },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_queue_push_subs_endpoint ON queue_push_subscriptions (endpoint_hash)",
          "CREATE INDEX idx_queue_push_subs_token ON queue_push_subscriptions (queue_token_hash)",
        ],
      });
      app.save(subs);
    }

    let deliveries = null;
    try {
      deliveries = app.findCollectionByNameOrId("queue_push_deliveries");
    } catch (_) {
      deliveries = null;
    }
    if (!deliveries) {
      deliveries = new Collection({
        type: "base",
        name: "queue_push_deliveries",
        listRule: HUB_SERVICO,
        viewRule: HUB_SERVICO,
        createRule: HUB_SERVICO,
        updateRule: HUB_SERVICO,
        deleteRule: HUB_SERVICO,
        fields: [
          {
            name: "event_key",
            type: "text",
            required: true,
            min: 64,
            max: 64,
            pattern: "^[a-f0-9]{64}$",
          },
          { name: "subscription_id", type: "text", required: true, min: 1, max: 64 },
          {
            name: "kind",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["approaching", "next", "called"],
          },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_queue_push_deliveries_event ON queue_push_deliveries (event_key)",
        ],
      });
      app.save(deliveries);
    }
  },
  (app) => {
    for (const name of ["queue_push_deliveries", "queue_push_subscriptions"]) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch (_) {
        // já removida
      }
    }
  },
);

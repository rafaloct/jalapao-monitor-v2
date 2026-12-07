/// <reference path="../pb_data/types.d.ts" />

// QUEUE-01: campo `queue_token` na collection legada `visits` — token opaco de
// alta entropia emitido no check-in do grupo (docs/contracts/queue-notification.md).
//
// O token ancora a rota publica `/fila/<token>` do Hub: a pagina do turista faz
// lookup token -> group_id -> todos os registros do grupo (fragmentos inclusos)
// e projeta somente a posicao sanitizada — nunca nomes, actor_id ou device_id.
//
// Por que `visits` e nao `place_visits`: a fila real do fervedouro vive na
// collection legada (`status=fila` do DashboardScreen/addToQueue). O contrato
// queue-visit.md §7 mapeia `visits.status=fila` -> `queue.entered`; o registro
// em `place_visits` so nasce na entrada efetiva (moveToWater -> registerArrival),
// quando a espera ja terminou — a posicao na fila nao existiria ali.
//
// Invariantes:
// - Token gerado no tablet com `Random.secure()` (24 chars alfanum, ~124 bits);
//   nunca sequencial, nunca PII (N7/N9 da ACCESS_MATRIX).
// - Campo opcional: registros antigos e atrativos sem fila seguem `null`.
// - Leitura publica ja e `""` no baseline (risco documentado) — a projecao
//   sanitizada acontece na rota `/api/fila/posicao`, que devolve so o minimo.
// - Migration 100% idempotente (up/down seguros).

migrate(
  (app) => {
    const visits = app.findCollectionByNameOrId("visits");

    if (!visits.fields.getByName("queue_token")) {
      visits.fields.add(
        new Field({
          name: "queue_token",
          type: "text",
          required: false,
          min: 0,
          max: 80,
          pattern: "^[a-z0-9]{20,40}$",
        }),
      );
    }

    const indexes = Array.isArray(visits.indexes) ? visits.indexes.slice() : [];
    if (!indexes.some((ix) => ix.indexOf("queue_token") !== -1)) {
      indexes.push("CREATE INDEX idx_visits_queue_token ON visits (queue_token)");
      visits.indexes = indexes;
    }

    app.save(visits);
  },
  (app) => {
    const visits = app.findCollectionByNameOrId("visits");

    if (Array.isArray(visits.indexes)) {
      visits.indexes = visits.indexes.filter(
        (ix) => ix.indexOf("queue_token") === -1,
      );
    }
    if (visits.fields.getByName("queue_token")) {
      visits.fields.removeByName("queue_token");
    }

    app.save(visits);
  },
);

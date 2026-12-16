/// <reference path="../pb_data/types.d.ts" />

// DEV-1 (#277): estado de cada tablet de posto — recorte v0 do contrato
// docs/contracts/device-heartbeat.md, sem a API /v1/devices.
//
// Um registro por instalação do app. O app grava no fim do ciclo de sync
// (sem timer novo) sempre no mesmo registro, com um id aleatório gerado uma
// vez e guardado no próprio tablet (Hive). O id NÃO é derivado do
// `tablet_id`: o PocketBase devolve o registro inteiro na resposta de um
// update permitido, então um id adivinhável deixaria qualquer um ler o
// estado com um PATCH vazio. `tablet_id` não é único: reinstalar o app gera
// registro novo, e o painel mostra o mais recente de cada tablet.
//
// O que guarda: versão do app, se há conta de posto vinculada (só o rótulo
// `posto-NN`, nunca e-mail), pendências da outbox e a idade da mais antiga,
// último sync limpo e o tipo do último erro. Nenhum dado de turista.
//
// Quem pode:
//   - ler: os mesmos papéis que entram no /painel (gestor, gerente,
//     coordenador, admin — PAINEL_ROLES em hub/src/lib/painel-access.ts),
//     que lê pelo proxy /api/pb com o token da sessão. Anônimo e operador
//     não listam nem consultam.
//   - criar/atualizar: aberto na transição, como as demais coleções do campo
//     hoje — um tablet ainda sem conta de posto precisa aparecer justamente
//     para a coordenação saber que falta vincular. Restrições: o `tablet_id`
//     não muda depois de criado, contadores não negativos, textos curtos.
//     Fecha junto com a entrega 3 (regras por papel).
//   - apagar: ninguém pela API (só superuser).
//
// `updated` (autodate do servidor) é a hora que vale para "visto há";
// `reported_at` é o relógio do tablet, informativo (diagnóstico de relógio).

const PAINEL =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || @request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin")';

const CREATE_RULE = '@request.body.tablet_id != ""';
const UPDATE_RULE =
  '@request.body.tablet_id:isset = false || @request.body.tablet_id = tablet_id';

migrate(
  (app) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId("device_status");
    } catch (_) {
      col = null;
    }
    if (col) return;

    col = new Collection({
      type: "base",
      name: "device_status",
      listRule: PAINEL,
      viewRule: PAINEL,
      createRule: CREATE_RULE,
      updateRule: UPDATE_RULE,
      deleteRule: null,
      fields: [
        { name: "tablet_id", type: "text", required: true, min: 1, max: 64 },
        { name: "app_version", type: "text", required: false, max: 40 },
        { name: "build_sha", type: "text", required: false, max: 40 },
        { name: "flavor", type: "text", required: false, max: 20 },
        {
          name: "account_kind",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["nenhuma", "posto", "gestao"],
        },
        { name: "posto_label", type: "text", required: false, max: 24, pattern: "^(posto-[0-9]{1,4})?$" },
        { name: "token_valid", type: "bool", required: false },
        { name: "pending_count", type: "number", required: false, min: 0, onlyInt: true },
        { name: "oldest_pending_at", type: "date", required: false },
        { name: "last_sync_ok_at", type: "date", required: false },
        {
          name: "last_error_kind",
          type: "select",
          required: false,
          maxSelect: 1,
          values: ["nenhum", "sem_rede", "conta", "recusado", "servidor", "outro"],
        },
        { name: "consecutive_failures", type: "number", required: false, min: 0, onlyInt: true },
        { name: "reported_at", type: "date", required: false },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE INDEX idx_device_status_tablet ON device_status (tablet_id)",
      ],
    });
    app.save(col);
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId("device_status"));
    } catch (_) {
      // já removida
    }
  },
);

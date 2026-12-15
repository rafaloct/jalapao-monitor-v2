/// <reference path="../pb_data/types.d.ts" />

// CTB-1: fotos de contribuição pública — place_media
// (docs/product/CONTRIBUICOES-PUBLICAS.md, fase F1).
//
// Quem escreve:
//   - o Hub, com a conta de serviço (hub-servico@jalapao-monitor.invalid),
//     depois do pipeline de filtros (Turnstile, limites, re-codificação sem
//     EXIF, data, distância, repetida, Cloud Vision, rostos desfocados);
//   - nunca o navegador do visitante: a coleção é fechada para anônimos.
// Quem lê:
//   - o Hub (conta de serviço), que publica só `aprovada` pela projeção
//     pública, sem autor, aparelho, distância ou resultado dos filtros;
//   - a moderação: coordenador/admin em tudo, gestor/gerente só do próprio
//     local (users.place_id).
// Ninguém apaga pela API (recusada fica `recusada`; retenção é rotina à parte).
//
// A conta de serviço é reconhecida pelo e-mail: o papel dela (`pesquisador`)
// é de leitura na matriz de acesso e não pode ganhar escrita aqui.
//
// Idempotente.

const SERVICO =
  '(@request.auth.collectionName = "users" && @request.auth.email = "hub-servico@jalapao-monitor.invalid")';
const GESTAO =
  '(@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin" || ' +
  '((@request.auth.role = "gestor" || @request.auth.role = "gerente") && @request.auth.place_id = place)))';
const LER_E_MODERAR = `${SERVICO} || ${GESTAO}`;

migrate(
  (app) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId("place_media");
    } catch (_) {
      col = null;
    }
    if (!col) {
      const places = app.findCollectionByNameOrId("places");
      const users = app.findCollectionByNameOrId("users");
      col = new Collection({
        type: "base",
        name: "place_media",
        fields: [
          { name: "place", type: "relation", required: true, collectionId: places.id, maxSelect: 1, cascadeDelete: false },
          { name: "source", type: "select", required: true, maxSelect: 1, values: ["posto", "colaborador", "visitante"] },
          { name: "author", type: "relation", required: false, collectionId: users.id, maxSelect: 1, cascadeDelete: false },
          { name: "device_hash", type: "text", required: false, max: 64 },
          {
            name: "file",
            type: "file",
            required: true,
            maxSelect: 1,
            maxSize: 8388608,
            mimeTypes: ["image/jpeg", "image/webp"],
            thumbs: ["160x160", "480x480", "800x0"],
          },
          { name: "kind", type: "select", required: true, maxSelect: 1, values: ["photo", "video"] },
          { name: "captured_at", type: "date", required: false },
          { name: "received_at", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
          { name: "distance_m", type: "number", required: false, min: 0 },
          { name: "accuracy_m", type: "number", required: false, min: 0 },
          { name: "caption", type: "text", required: false, max: 140 },
          { name: "status", type: "select", required: true, maxSelect: 1, values: ["recebida", "aprovada", "recusada", "oculta"] },
          { name: "checks", type: "json", required: false, maxSize: 20000 },
          { name: "phash", type: "text", required: false, max: 16 },
          {
            name: "reject_reason",
            type: "select",
            required: false,
            maxSelect: 1,
            values: ["impropria", "print_texto", "repetida", "antiga", "fora_do_local", "baixa_qualidade", "outra"],
          },
          { name: "reviewed_by", type: "relation", required: false, collectionId: users.id, maxSelect: 1, cascadeDelete: false },
          { name: "reviewed_at", type: "date", required: false },
          { name: "reports", type: "number", required: false, min: 0, onlyInt: true },
          { name: "license", type: "select", required: true, maxSelect: 1, values: ["CC-BY-4.0"] },
          { name: "is_daily_shot", type: "bool", required: false },
        ],
        indexes: [
          "CREATE INDEX idx_place_media_place_status ON place_media (place, status, received_at)",
          "CREATE INDEX idx_place_media_device ON place_media (device_hash, received_at)",
          "CREATE INDEX idx_place_media_phash ON place_media (place, phash)",
        ],
      });
    }
    col.listRule = LER_E_MODERAR;
    col.viewRule = LER_E_MODERAR;
    col.createRule = SERVICO;
    col.updateRule = LER_E_MODERAR;
    col.deleteRule = null;
    app.save(col);
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("place_media");
      app.delete(col);
    } catch (_) {
      // já não existe
    }
  },
);

/// <reference path="../pb_data/types.d.ts" />

// BATH-1 (#370, ADR 0004 aceita com emendas em 2026-12-18): ciclo de banho
// configurável por fervedouro — `places.bath_cycle_minutes` + log de alteração.
//
// Campo: number inteiro anulável, faixa 10–120 (piso 10, emenda 1). Ausente/
// vazio = sem referência configurada (o PocketBase devolve number vazio como
// 0, não null — Hub/app tratam 0/ausente como não configurado); a resolução
// (mediana real > campo >
// fallback 20) é do Hub (#371) e do app (#372) — esta migration só cria o
// dado e o escopo de escrita. Buffer de foto NÃO entra no servidor (emenda 3).
//
// Regras de escrita em `places` (emenda 2 — gerente edita o próprio local,
// com log e escrita escopada):
//   - `coordenador`/`admin`: território (sem campo de território no schema,
//     território = todos os places), como hoje. `gestor` e
//     `lideranca_comunitaria` mantêm a escrita geral que já tinham (SEC-3);
//     retirá-la seria mudança de especificação fora da ADR 0004.
//   - `gerente`: SAI da escrita geral (antes editava qualquer place/campo) e
//     passa a poder somente atualizar `bath_cycle_minutes` do próprio place
//     (`users.place_id = places.id`), somente quando `type = "fervedouro"`,
//     e somente esse campo no body (`:isset = false` em todos os demais,
//     mesmo padrão da guarda de `users.place_id` da PAY-7a). Cliente do
//     gerente precisa mandar PATCH parcial só com o campo — payload completo
//     de cadastro é recusado (403) para esse papel.
//   - `createRule`: gerente também sai (não cria place); demais papéis e a
//     trava CLPI/AUD-5 intactos. `listRule`/`viewRule`/`deleteRule` intactos.
//
// Log de alteração: collection append-only `place_bath_cycle_events`, no
// padrão de `place_merge_events` (MGR-1) e `manual_adjustment_events`
// (AUD-3) — escrita pelo cliente que altera o campo, ator amarrado na regra
// (`actor_id = @request.auth.email`, `actor_role = @request.auth.role`),
// gerente só registra evento do próprio place, `updateRule`/`deleteRule`
// null. Quem altera `bath_cycle_minutes` (Hub #371 / app #372) grava o
// evento com valor anterior/novo na mesma operação do cliente.
// Limite conhecido: não há `pb_hooks` versionado neste repo (o diretório é
// volume nos composes, fora da imagem), então o log não é gerado pelo
// servidor — escrita direta via API sem evento continua possível para quem
// já tem escrita no campo, igual às trilhas MGR-1/AUD-3 existentes.
//
// Aplicar só em staging, com backup/health; produção é gate expresso de
// Rafael (ADR 0004 §4). Migration idempotente; down restaura as regras
// SEC-3 e preserva campo/eventos (não apagar config nem trilha).

const AUD5_PLACES_CREATE =
  '(@request.body.status != "active") || (' +
  '(@request.auth.id != "" && (@request.auth.role = "lideranca_comunitaria" || @request.auth.role = "coordenador" || @request.auth.role = "gestor" || @request.auth.role = "admin"))' +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && (@request.body.community_approval_status = "approved" && ' +
  '@request.body.community_association_id != "" && ' +
  '@request.body.community_approved_by != "" && ' +
  '@request.body.community_approved_at != "" && ' +
  '@request.body.community_approval_record_id != "")' +
  ")";

const AUD5_PLACES_UPDATE =
  '(@request.body.status != "active" || status = "active") || (' +
  '(@request.auth.id != "" && (@request.auth.role = "lideranca_comunitaria" || @request.auth.role = "coordenador" || @request.auth.role = "gestor" || @request.auth.role = "admin"))' +
  ' && public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && public_layer_visibility != "restricted_community"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && community_approval_status != "rejected"' +
  ' && @request.body.community_approval_status != "rejected"' +
  " && ((" +
  '@request.body.community_approval_status = "approved" && ' +
  '@request.body.community_association_id != "" && ' +
  '@request.body.community_approved_by != "" && ' +
  '@request.body.community_approved_at != "" && ' +
  '@request.body.community_approval_record_id != ""' +
  ") || (" +
  'community_approval_status = "approved" && ' +
  'community_association_id != "" && ' +
  'community_approved_by != "" && ' +
  'community_approved_at != "" && ' +
  'community_approval_record_id != "" && ' +
  '@request.body.community_approval_status != "pending" && ' +
  '@request.body.community_approval_status != "rejected" && ' +
  '@request.body.community_approval_status != "not_required"' +
  ")))";

// Escrita geral anterior (SEC-3, 1797800000) — restaurada no down.
const GESTAO_OU_LIDERANCA =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin" || ' +
  '@request.auth.role = "lideranca_comunitaria")';

// Escrita geral nova: idem, sem `gerente` (que fica só com o escopo abaixo).
const GESTAO_SEM_GERENTE =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin" || ' +
  '@request.auth.role = "lideranca_comunitaria")';

// Todos os campos de `places` exceto `bath_cycle_minutes` (e `id`, que o
// PocketBase não deixa trocar via update). Se um campo novo entrar em
// `places`, ele precisa entrar aqui também, senão o gerente passa a poder
// enviá-lo junto do ciclo.
const CAMPOS_FORA_DO_ESCOPO_GERENTE = [
  "name",
  "type",
  "latitude",
  "longitude",
  "capacity_total",
  "owner_name",
  "contact_phone",
  "status",
  "description",
  "operating_hours",
  "photo_ids",
  "created_by_tablet_id",
  "created_at_v2",
  "approved_by_user_id",
  "approved_at",
  "requires_community_approval",
  "community_approval_status",
  "community_association_id",
  "community_approval_record_id",
  "community_approved_by",
  "community_approved_at",
  "public_layer_visibility",
  "ticket_pubkey",
  "payments_mode",
  "daily_rate_cents",
  "daily_rate_updated_at",
  "created",
  "updated",
  "image",
  "meal_cutoff_local",
  "gallery",
];

const SOMENTE_BATH_CYCLE_NO_BODY =
  '@request.body.bath_cycle_minutes:isset = true && ' +
  CAMPOS_FORA_DO_ESCOPO_GERENTE.map(
    (f) => `@request.body.${f}:isset = false`,
  ).join(" && ");

const GERENTE_ESCOPADO =
  '@request.auth.collectionName = "users" && ' +
  '@request.auth.role = "gerente" && ' +
  '@request.auth.place_id != "" && ' +
  "@request.auth.place_id = id && " +
  'type = "fervedouro" && (' +
  SOMENTE_BATH_CYCLE_NO_BODY +
  ")";

const PLACES_CREATE_NOVO = `(${GESTAO_SEM_GERENTE}) && (${AUD5_PLACES_CREATE})`;
const PLACES_UPDATE_NOVO =
  `((${GESTAO_SEM_GERENTE}) || (${GERENTE_ESCOPADO})) && (${AUD5_PLACES_UPDATE})`;
const PLACES_CREATE_ANTERIOR = `(${GESTAO_OU_LIDERANCA}) && (${AUD5_PLACES_CREATE})`;
const PLACES_UPDATE_ANTERIOR = `(${GESTAO_OU_LIDERANCA}) && (${AUD5_PLACES_UPDATE})`;

// Log append-only: quem pode registrar é quem pode alterar o campo, com o
// ator amarrado à conta autenticada; gerente só do próprio place.
const EVENTO_ATORES =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin" || ' +
  '@request.auth.role = "lideranca_comunitaria" || ' +
  '(@request.auth.role = "gerente" && @request.auth.place_id != "" && ' +
  "@request.auth.place_id = place_id))";

const EVENTO_CREATE =
  `(${EVENTO_ATORES}) && actor_id = @request.auth.email && ` +
  "actor_role = @request.auth.role";

const EVENTO_LEITURA =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin" || ' +
  '@request.auth.role = "lideranca_comunitaria" || ' +
  '(@request.auth.role = "gerente" && @request.auth.place_id != "" && ' +
  "@request.auth.place_id = place_id))";

migrate(
  (app) => {
    let places = null;
    try {
      places = app.findCollectionByNameOrId("places");
    } catch (_) {
      places = null;
    }
    if (!places) return; // collection ausente — nada a fazer

    // 1. Campo anulável 10–120 (idempotente; corrige limites se já existir).
    let campo = places.fields.getByName("bath_cycle_minutes");
    if (!campo) {
      places.fields.add(
        new Field({
          name: "bath_cycle_minutes",
          type: "number",
          required: false,
          onlyInt: true,
          min: 10,
          max: 120,
        }),
      );
    } else {
      campo.required = false;
      campo.onlyInt = true;
      campo.min = 10;
      campo.max = 120;
    }

    // 2. Regras escopadas (gerente só o próprio fervedouro, só este campo).
    places.createRule = PLACES_CREATE_NOVO;
    places.updateRule = PLACES_UPDATE_NOVO;
    app.save(places);

    // 3. Log de alteração append-only.
    let eventos = null;
    try {
      eventos = app.findCollectionByNameOrId("place_bath_cycle_events");
    } catch (_) {
      eventos = null;
    }
    if (!eventos) {
      eventos = new Collection({
        type: "base",
        name: "place_bath_cycle_events",
        listRule: EVENTO_LEITURA,
        viewRule: EVENTO_LEITURA,
        createRule: EVENTO_CREATE,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: "place_id", type: "text", required: true, max: 64 },
          {
            // 0/vazio = sem referência configurada (fallback 20 no Hub/app).
            name: "previous_value",
            type: "number",
            required: false,
            onlyInt: true,
            min: 0,
            max: 120,
          },
          {
            name: "new_value",
            type: "number",
            required: false,
            onlyInt: true,
            min: 0,
            max: 120,
          },
          { name: "actor_id", type: "text", required: true, max: 160 },
          {
            name: "actor_role",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "gerente",
              "gestor",
              "coordenador",
              "admin",
              "lideranca_comunitaria",
            ],
          },
          {
            name: "source",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["app_tablet", "hub", "api"],
          },
          { name: "reason", type: "text", required: false, max: 500 },
          { name: "occurred_at", type: "date", required: true },
          { name: "created", type: "autodate", onCreate: true },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE INDEX idx_place_bath_cycle_events_place ON place_bath_cycle_events (place_id, occurred_at)",
        ],
      });
      app.save(eventos);
    }
  },
  (app) => {
    // Down: restaura as regras SEC-3. Campo e log são preservados para não
    // apagar configuração nem trilha de alteração (padrão FOL-3).
    let places = null;
    try {
      places = app.findCollectionByNameOrId("places");
    } catch (_) {
      places = null;
    }
    if (!places) return;
    places.createRule = PLACES_CREATE_ANTERIOR;
    places.updateRule = PLACES_UPDATE_ANTERIOR;
    app.save(places);
  },
);

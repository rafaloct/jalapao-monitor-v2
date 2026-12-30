/// <reference path="../pb_data/types.d.ts" />

// WA-1 — operação do atrativo por WhatsApp (ponte Chatwoot → Hub).
//
// 1. `whatsapp_operator_links` — vínculo número de WhatsApp → place.
//    É credencial operacional: só a gestão cria ou troca (igual ao
//    anti-sequestro do autocadastro). Nada se apaga: desativar com
//    `active=false`. Um número só pode ter UM vínculo ativo.
// 2. `whatsapp_operator_events` — auditoria append-only de cada passo
//    da ponte (proposto/confirmado/gravado/recusado/erro/...). Só a
//    conta de serviço do Hub cria; gestão lê; ninguém altera ou apaga.
//    Telefone só mascarado; texto só um trecho curto normalizado.
// 3. `visits.createRule` — além de OPERACAO_CAMPO (inalterado), a conta
//    de serviço do Hub pode criar SOMENTE chegada na fila vinda do
//    WhatsApp: `status=fila`, `tablet_id=WHATSAPP-9`, `place_id`
//    preenchido, 1–60 pessoas, sem entrada/saída. Update continua só
//    OPERACAO_CAMPO (chamar/entrar/sair seguem no tablet).
//
// Idempotente. Aplicar em staging/produção é gate do mantenedor; esta
// migration só entra no repo. Down restaura a regra exata da SEC-3.

const GESTAO =
  '@request.auth.collectionName = "users" && ' +
  '(@request.auth.role = "admin" || @request.auth.role = "coordenador" || @request.auth.role = "gestor")';

const SERVICO =
  '(@request.auth.collectionName = "users" && ' +
  '@request.auth.email = "hub-servico@jalapao-monitor.invalid")';

// Regra exata de 1797800000_sec3_fechar_acesso_anonimo.js (down restaura).
const OPERACAO_CAMPO =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "operador" || ' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin")';

const CREATE_SERVICO_WHATSAPP =
  `(${SERVICO} && @request.body.status = "fila" && ` +
  '@request.body.tablet_id = "WHATSAPP-9" && @request.body.place_id != "" && ' +
  '@request.body.pax_qty > 0 && @request.body.pax_qty <= 60 && ' +
  '@request.body.entry_time:isset = false && @request.body.exit_time:isset = false)';

const VISITS_CREATE_NOVO = `(${OPERACAO_CAMPO}) || ${CREATE_SERVICO_WHATSAPP}`;

const INTENTS = [
  "fila.chegada",
  "fila.chamar",
  "fila.entrou",
  "fila.saiu",
  "reserva.nova",
  "reserva.cancelar",
  "folio.lancar",
  "caixa.consultar",
  "caixa.fechar",
  "checkout.cobrar",
  "perfil.atualizar",
  "consulta.status",
  "ajuda",
  "humano",
  "desconhecida",
];

function findOrNull(app, name) {
  try {
    return app.findCollectionByNameOrId(name);
  } catch (_) {
    return null;
  }
}

function setVisitsCreate(app, rule) {
  const visits = findOrNull(app, "visits");
  if (!visits) return; // ambiente sem a coleção legada
  visits.createRule = rule;
  app.save(visits);
}

migrate(
  (app) => {
    if (!findOrNull(app, "whatsapp_operator_links")) {
      app.save(
        new Collection({
          type: "base",
          name: "whatsapp_operator_links",
          listRule: `(${GESTAO}) || ${SERVICO}`,
          viewRule: `(${GESTAO}) || ${SERVICO}`,
          createRule: GESTAO,
          updateRule: GESTAO,
          deleteRule: null,
          fields: [
            { name: "user_id", type: "text", required: true, min: 1, max: 64 },
            { name: "place_id", type: "text", required: true, min: 1, max: 64 },
            // Só dígitos com DDI 55 (12 ou 13 chars), como place_claims.whatsapp.
            { name: "whatsapp", type: "text", required: true, min: 12, max: 13, pattern: "^55[0-9]{10,11}$" },
            { name: "role", type: "select", required: true, maxSelect: 1, values: ["operador", "gerente"] },
            { name: "active", type: "bool", required: false },
            { name: "linked_by", type: "text", required: false, max: 64 },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
            { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
          ],
          indexes: [
            "CREATE UNIQUE INDEX idx_wa_links_active_whatsapp ON whatsapp_operator_links (whatsapp) WHERE active = TRUE",
            "CREATE INDEX idx_wa_links_place ON whatsapp_operator_links (place_id)",
          ],
        }),
      );
    }

    if (!findOrNull(app, "whatsapp_operator_events")) {
      app.save(
        new Collection({
          type: "base",
          name: "whatsapp_operator_events",
          listRule: `(${GESTAO}) || ${SERVICO}`,
          viewRule: `(${GESTAO}) || ${SERVICO}`,
          createRule: SERVICO,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: "idempotency_key", type: "text", required: true, min: 8, max: 64 },
            {
              name: "kind",
              type: "select",
              required: true,
              maxSelect: 1,
              values: [
                "proposto",
                "confirmado",
                "gravado",
                "recusado",
                "erro",
                "leitura",
                "nao_habilitado",
                "esclarecimento",
                "ajuda",
                "humano",
              ],
            },
            { name: "intent", type: "select", required: false, maxSelect: 1, values: INTENTS },
            { name: "place_id", type: "text", required: true, min: 1, max: 64 },
            { name: "user_id", type: "text", required: false, max: 64 },
            // Nunca o número inteiro: DDI+DDD e 4 últimos (5563*****1234).
            { name: "phone_masked", type: "text", required: false, max: 20, pattern: "^[0-9*]*$" },
            { name: "chatwoot_conversation_id", type: "text", required: true, min: 1, max: 32 },
            { name: "chatwoot_message_id", type: "text", required: true, min: 1, max: 32 },
            // Intenção estruturada (schema fechado do Hub), nunca texto livre executável.
            { name: "payload", type: "json", required: false, maxSize: 2000 },
            { name: "ref_key", type: "text", required: false, max: 64 },
            { name: "record_collection", type: "text", required: false, max: 32 },
            { name: "record_id", type: "text", required: false, max: 32 },
            // Trecho mínimo para disputa/auditoria (texto normalizado do próprio operador).
            { name: "text_excerpt", type: "text", required: false, max: 160 },
            { name: "occurred_at", type: "date", required: true },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          ],
          indexes: [
            "CREATE UNIQUE INDEX idx_wa_events_idempotency ON whatsapp_operator_events (idempotency_key)",
            "CREATE INDEX idx_wa_events_conversation ON whatsapp_operator_events (chatwoot_conversation_id, occurred_at)",
            "CREATE INDEX idx_wa_events_place ON whatsapp_operator_events (place_id, occurred_at)",
          ],
        }),
      );
    }

    setVisitsCreate(app, VISITS_CREATE_NOVO);
  },
  (app) => {
    setVisitsCreate(app, OPERACAO_CAMPO);
    for (const name of ["whatsapp_operator_events", "whatsapp_operator_links"]) {
      const col = findOrNull(app, name);
      if (col) app.delete(col);
    }
  },
);

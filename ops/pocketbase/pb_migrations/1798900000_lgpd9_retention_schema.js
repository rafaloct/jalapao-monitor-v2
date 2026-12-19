/// <reference path="../pb_data/types.d.ts" />

// LGPD-9 / retenção (#13): schema mínimo para os prazos aprovados na
// ata de 2026-12-19 (docs/security/ATA_DECISOES_LGPD_2026-12-19.md,
// LGPD-4/LGPD-6) e em docs/security/RETENTION_POLICY.md §3/§6:
//
//   1. `users.link_ended_at` — fim do vínculo da conta de equipe.
//      Âncora da regra R6 (vínculo + 30 dias -> revisão manual de
//      offboarding). Sem este campo a sinalização dependia de campo
//      ad-hoc no export. O campo NÃO é auto-atribuível: create/update
//      pela API rejeitam `link_ended_at` no body (mesma guarda de
//      `role`/`place_id`); só superuser/processo de offboarding grava.
//   2. `offer_subscribers` — consentimento de ofertas
//      (docs/contracts/daily-offers.md §3 + OPTIN-COMUNICACAO-LGPD.md
//      §3): expira em 180 dias sem interação (`last_interaction_at`,
//      fallback `opt_in_at`; `consent_expires_at` é o prazo gravado
//      pelo emissor) e a revogação (`opt_out_at`) é efetiva em até
//      24h (`revocation_due_at`); depois disso o contato é
//      anonimizado pela purga e o registro vira tombstone.
//   3. `data_subject_requests` — registro de pedido de titular
//      (LGPD art. 18; canal adm@triovia.org, resposta em até 15 dias,
//      `due_at`): retenção de 5 anos (`retention_until`); ao fim, a
//      purga limpa os resumos e preserva o fato do pedido (tipo,
//      datas, status), nunca cópia de documento de identidade.
//
// Regras fail-closed: nenhuma das duas collections novas aceita
// anônimo nem papel operacional. Leitura/escrita só para
// `admin`/`coordenador` (encarregado/coordenação) — superuser ignora
// regras e é o caminho da purga e de um futuro endpoint de captura
// server-side. Delete pela API: ninguém (`deleteRule: null`);
// eliminação é anonimização por sobrescrita (política §5.1).
//
// Esta migration só cria schema: não coleta consentimento, não liga
// envio, não agenda purga e não deve ser aplicada em staging/produção
// sem o gate humano próprio. Idempotente; tolerante a `users`
// ausente (ambiente parcial) para o campo novo.

const ENCARREGADO =
  '@request.auth.collectionName = "users" && ' +
  '(@request.auth.role = "admin" || @request.auth.role = "coordenador")';

const LINK_ENDED_GUARD = "@request.body.link_ended_at:isset = false";

function comGuarda(rule) {
  if (rule === null || rule === undefined) return rule; // só superuser: já fechado
  if (String(rule).includes("link_ended_at")) return rule;
  if (rule === "") return LINK_ENDED_GUARD;
  return `(${rule}) && ${LINK_ENDED_GUARD}`;
}

function semGuarda(rule) {
  if (typeof rule !== "string") return rule;
  return rule
    .replace(` && ${LINK_ENDED_GUARD}`, "")
    .replace(`${LINK_ENDED_GUARD} && `, "")
    .replace(LINK_ENDED_GUARD, "");
}

function existe(app, name) {
  try {
    return app.findCollectionByNameOrId(name);
  } catch (_) {
    return null;
  }
}

function criarOfferSubscribers(app) {
  if (existe(app, "offer_subscribers")) return;
  const col = new Collection({
    type: "base",
    name: "offer_subscribers",
    listRule: ENCARREGADO,
    viewRule: ENCARREGADO,
    createRule: ENCARREGADO,
    updateRule: ENCARREGADO,
    deleteRule: null,
    fields: [
      // `contact` é o único identificador direto (telefone/e-mail).
      // Obrigatório na captura; a purga o sobrescreve com "" no
      // tombstone — por isso NÃO é `required` no schema: um campo
      // required impediria a anonimização por sobrescrita (§5.1).
      { name: "contact", type: "text", required: false, max: 320 },
      // sha256 do texto de consentimento exibido + versão (OPTIN §5).
      { name: "consent_basis", type: "text", required: true, min: 1, max: 160 },
      {
        name: "channel",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["whatsapp"],
      },
      { name: "opt_in_at", type: "date", required: true },
      { name: "opt_out_at", type: "date", required: false },
      { name: "last_interaction_at", type: "date", required: false },
      // Prazo gravado pelo emissor: última interação/opt-in + 180d.
      { name: "consent_expires_at", type: "date", required: false },
      // opt_out_at + 24h: teto para a revogação ser efetiva.
      { name: "revocation_due_at", type: "date", required: false },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["active", "revoked", "expired"],
      },
      {
        name: "interests",
        type: "select",
        required: false,
        maxSelect: 8,
        values: [
          "all",
          "meal_today",
          "activity",
          "event",
          "day_use",
          "transport",
          "craft",
          "other",
        ],
      },
      {
        name: "region_scope",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["place", "circuit", "territory"],
      },
      { name: "place_id", type: "text", required: false, max: 64 },
      { name: "anonymized_at", type: "date", required: false },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_offer_subscribers_status_expires ON offer_subscribers (status, consent_expires_at)",
      "CREATE INDEX idx_offer_subscribers_opt_out ON offer_subscribers (opt_out_at)",
    ],
  });
  app.save(col);
}

function criarDataSubjectRequests(app) {
  if (existe(app, "data_subject_requests")) return;
  const col = new Collection({
    type: "base",
    name: "data_subject_requests",
    listRule: ENCARREGADO,
    viewRule: ENCARREGADO,
    createRule: ENCARREGADO,
    updateRule: ENCARREGADO,
    deleteRule: null,
    fields: [
      {
        name: "request_type",
        type: "select",
        required: true,
        maxSelect: 1,
        values: [
          "confirmacao",
          "acesso",
          "correcao",
          "eliminacao",
          "revogacao",
          "portabilidade",
          "informacao_compartilhamento",
          "oposicao",
          "outro",
        ],
      },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: [
          "recebida",
          "em_analise",
          "respondida",
          "negada_fundamentada",
          "concluida",
        ],
      },
      {
        name: "channel",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["email", "presencial", "telefone", "outro"],
      },
      // Controladoria por finalidade (LGPD-1): quem responde.
      {
        name: "controller_scope",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["atrativo", "triovia_plataforma", "triovia_pesquisa"],
      },
      { name: "place_id", type: "text", required: false, max: 64 },
      { name: "received_at", type: "date", required: true },
      // received_at + 15 dias (LGPD-6 / art. 19 §1º).
      { name: "due_at", type: "date", required: false },
      { name: "responded_at", type: "date", required: false },
      // received_at + 5 anos (R11): depois, só o fato permanece.
      { name: "retention_until", type: "date", required: false },
      // Resumos mínimos do pedido/resposta (pii-adjacentes): sem
      // nome/documento do titular — a identidade fica no canal de
      // origem (e-mail do encarregado), não duplicada aqui.
      { name: "request_summary", type: "text", required: false, max: 1000 },
      { name: "response_summary", type: "text", required: false, max: 1000 },
      { name: "handler_user_id", type: "text", required: false, max: 64 },
      { name: "anonymized_at", type: "date", required: false },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_data_subject_requests_retention ON data_subject_requests (retention_until)",
      "CREATE INDEX idx_data_subject_requests_status_due ON data_subject_requests (status, due_at)",
    ],
  });
  app.save(col);
}

migrate(
  (app) => {
    const users = existe(app, "users");
    if (users) {
      if (!users.fields.getByName("link_ended_at")) {
        users.fields.add(
          new Field({ name: "link_ended_at", type: "date", required: false }),
        );
      }
      users.createRule = comGuarda(users.createRule);
      users.updateRule = comGuarda(users.updateRule);
      app.save(users);
    }
    criarOfferSubscribers(app);
    criarDataSubjectRequests(app);
  },
  (app) => {
    // Down destrutivo nas collections novas (apaga os registros):
    // só rodar com backup e antes de qualquer dado real — o caminho
    // normal de eliminação é a purga por anonimização, não rollback.
    for (const name of ["data_subject_requests", "offer_subscribers"]) {
      const col = existe(app, name);
      if (col) app.delete(col);
    }
    const users = existe(app, "users");
    if (users) {
      users.createRule = semGuarda(users.createRule);
      users.updateRule = semGuarda(users.updateRule);
      if (users.fields.getByName("link_ended_at")) {
        users.fields.removeByName("link_ended_at");
      }
      app.save(users);
    }
  },
);

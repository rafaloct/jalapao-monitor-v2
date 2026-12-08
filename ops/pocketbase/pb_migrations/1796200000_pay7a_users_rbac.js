/// <reference path="../pb_data/types.d.ts" />

// PAY-7a (issue #167, fatia 1/4): RBAC do painel de pagamentos no Hub.
//
// - `users.place_id` (text, opcional): vincula a conta ao empreendimento que
//   ela representa. PAY-7c usa esse campo para o RBAC do proxy pay-api
//   (`agente_arrecadador` so ve orders do proprio place_id; gestor/admin ve todos).
// - `users.role` ganha o valor `agente_arrecadador` (papel legal do Dec.
//   099/2026 art. 2o, IV — sem poder de policia; ver ACCESS_MATRIX/AWS-1).
//   Estritamente aditivo: o enum existente de cada ambiente e preservado
//   (staging ja tem `lideranca_comunitaria` do AUD-5, prod ainda nao).
//
// Seguranca (mesmo raciocinio da guarda de `role` em 1791518600): com
// createRule aberta e updateRule self-service, `place_id` nao pode ser campo
// livre — senao qualquer conta se vincula a qualquer place e o RBAC
// por-place do PAY-7c e contornavel. As regras abaixo rejeitam `place_id`
// no body; superuser ignora regras e atribui o vinculo (admin UI / scripts ops).
//
// Seed sintetico: `agente-e2e@example.invalid` (role agente_arrecadador)
// vinculado ao place de staging `hg806minn0x4irp` (Restaurante Teste).
// Guardado: so e criado quando o place existe nesta instalacao — em prod o
// place nao existe e o seed vira no-op. Senha `e2e-agente-sintetico` (conta
// sintetica .invalid, mesmo padrao do gestor-e2e do ciclo J-*).
//
// Migration idempotente.
const AGENTE_ROLE = "agente_arrecadador";
const SEED_PLACE_ID = "hg806minn0x4irp";
const SEED_EMAIL = "agente-e2e@example.invalid";
const SEED_PASSWORD = "e2e-agente-sintetico";

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");

    // 1. users.place_id (text, opcional)
    if (!users.fields.getByName("place_id")) {
      users.fields.add(
        new Field({ name: "place_id", type: "text", required: false, max: 64 }),
      );
    }

    // 2. role enum += agente_arrecadador (aditivo, preserva valores do ambiente)
    const roleField = users.fields.getByName("role");
    if (roleField && Array.isArray(roleField.values)) {
      if (!roleField.values.includes(AGENTE_ROLE)) {
        roleField.values = [...roleField.values, AGENTE_ROLE];
      }
    }

    // 3. Guarda de vinculo: place_id nao pode ser auto-atribuido via API
    users.createRule =
      "@request.body.role:isset = false && @request.body.place_id:isset = false";
    users.updateRule =
      "id = @request.auth.id && @request.body.role:isset = false && @request.body.place_id:isset = false";

    app.save(users);

    // 4. Seed do agente de teste — somente se o place existir nesta instalacao
    let placeExists = false;
    try {
      placeExists = !!app.findFirstRecordByData("places", "id", SEED_PLACE_ID);
    } catch (_) {
      placeExists = false;
    }

    if (placeExists) {
      let agente = null;
      try {
        agente = app.findFirstRecordByData("users", "email", SEED_EMAIL);
      } catch (_) {
        agente = null;
      }
      if (!agente) {
        agente = new Record(users);
        agente.set("email", SEED_EMAIL);
        agente.set("verified", true);
        agente.setPassword(SEED_PASSWORD);
      }
      agente.set("role", AGENTE_ROLE);
      agente.set("place_id", SEED_PLACE_ID);
      app.save(agente);
    }
  },
  (app) => {
    // Down: remove so o que esta migration adicionou (preservar dados).
    const users = app.findCollectionByNameOrId("users");
    const roleField = users.fields.getByName("role");
    if (roleField && Array.isArray(roleField.values)) {
      roleField.values = roleField.values.filter((v) => v !== AGENTE_ROLE);
    }
    if (users.fields.getByName("place_id")) {
      users.fields.removeByName("place_id");
    }
    users.createRule = "@request.body.role:isset = false";
    users.updateRule = "id = @request.auth.id && @request.body.role:isset = false";
    app.save(users);

    try {
      const agente = app.findFirstRecordByData("users", "email", SEED_EMAIL);
      if (agente) {
        app.delete(agente);
      }
    } catch (_) {
      // seed ausente — nada a fazer
    }
  },
);

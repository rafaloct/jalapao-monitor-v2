/// <reference path="../pb_data/types.d.ts" />

// ACT-1 (continuação) — o resgate precisa vincular `users.place_id`.
//
// Sem isto a chave cria o resgate, mas a conta continua sem vínculo e
// as regras por-place (folio, ciclo do gerente) não reconhecem o
// atrativo em trial. A guarda PAY-7a proíbe auto-atribuição de
// `place_id`; a exceção é estreita: só a conta de serviço do Hub, só
// o campo `place_id`, e só quando a conta ainda não tem vínculo (ou
// já tem o mesmo) — nunca captura nem troca o place de outra conta.

const SERVICO =
  '(@request.auth.collectionName = "users" && ' +
  '@request.auth.email = "hub-servico@jalapao-monitor.invalid")';

// Serviço só escreve place_id: todos os outros campos editáveis da
// conta ficam fora do body.
const SO_PLACE_ID = [
  "name",
  "avatar",
  "role",
  "link_ended_at",
  "email",
  "password",
  "passwordConfirm",
  "oldPassword",
  "verified",
  "emailVisibility",
]
  .map((campo) => `@request.body.${campo}:isset = false`)
  .join(" && ");

const VINCULO_SERVICO =
  `(${SERVICO} && ${SO_PLACE_ID} && ` +
  '(@request.body.place_id:isset = true) && ' +
  '(place_id = "" || place_id = @request.body.place_id))';

function existe(app, name) {
  try {
    return app.findCollectionByNameOrId(name);
  } catch (_) {
    return null;
  }
}

migrate(
  (app) => {
    const users = existe(app, "users");
    if (!users) return;
    const atual = String(users.updateRule || "");
    if (!atual.includes("hub-servico@jalapao-monitor.invalid")) {
      users.updateRule = atual
        ? `(${atual}) || ${VINCULO_SERVICO}`
        : VINCULO_SERVICO;
      app.save(users);
    }
  },
  (app) => {
    const users = existe(app, "users");
    if (!users) return;
    const atual = String(users.updateRule || "");
    const semServico = atual
      .replace(` || ${VINCULO_SERVICO}`, "")
      .replace(VINCULO_SERVICO, "")
      .trim();
    // Restaura a guarda self-service conhecida se sobrar vazio.
    users.updateRule =
      semServico ||
      "id = @request.auth.id && @request.body.role:isset = false && " +
        "@request.body.place_id:isset = false && " +
        "@request.body.link_ended_at:isset = false";
    app.save(users);
  },
);

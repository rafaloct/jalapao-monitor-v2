/// <reference path="../pb_data/types.d.ts" />

// FOL-01 / Incremento 5: escrita mínima da conta de serviço do Hub em
// `meal_order` para a conta pública `/conta/<token>` (spec
// docs/contracts/folio.md §9; hub/src/lib/conta.ts).
//
// O problema: `order.place`/`order.cancel` do canal público rodam no
// servidor do Hub com a conta de serviço `PB_SERVICE_*`
// (hub-servico@jalapao-monitor.invalid, papel `pesquisador` —
// ops/pocketbase/criar-contas.py), mas create/update de `meal_order`
// exigem OPERACAO_CAMPO (1798000000). Promover a conta a `operador`
// daria escrita operacional em todas as collections SEC-3 à conta que
// já lê o território inteiro — privilégio demais para dois comandos.
//
// A solução segue o precedente de `place_media` (1797600000): a conta é
// reconhecida pelo e-mail exato e ganha só o recorte que o `/conta`
// executa, sem tocar no papel dela:
//
//   - create: só `source=tourist_qr`, `state=placed`, `session_id=""`
//     (ator de serviço, D4) e `unit_amount_cents > 0` (preço nasce do
//     cardápio server-side; pedido público gratuito não existe).
//   - update: só a transição de cancelamento `placed|confirmed ->
//     cancelled`, com todos os demais campos imutáveis (`:isset`,
//     precedente DEV-1 em 1797800000) — na prática só `state` e
//     `cancelled_at` mudam. Sem restrição de `source`: o hóspede
//     cancela pedido do próprio folio, inclusive o lançado no tablet
//     (`app_tablet`); quem garante o escopo do folio é o token
//     verificado no Hub, a regra garante a forma da transição.
//
// Leitura não muda: tudo que o `/conta` lê já passa para `pesquisador`
// sem `place_id` via CONTA_COM_PAPEL + escopo — `guest_folio`,
// `folio_charge`, `payments` e `meal_order` (1798000000/1798200000),
// `reservations` e `menu_items` (SEC-3, 1797800000). `places` mantém a
// trava CLPI/AUD-5: place restrito não expõe `meal_cutoff_local` ao
// serviço e o Hub cai no default da spec (16:00 BRT) — aceito, não se
// alarga CLPI por um cutoff.
//
// Pressuposto operacional: a conta de serviço continua sem
// `users.place_id` (criar-contas.py não define vínculo); o escopo por
// place abaixo preserva a semântica SEC-3 se um dia ela for vinculada
// (aí só escreve no próprio place, igual à leitura).
//
// Idempotente, tolera `meal_order` ausente e reversível: o down
// restaura exatamente as regras de create/update da 1798000000.
// list/view/delete não são tocados. Aplicar em staging/produção é gate
// do mantenedor — esta migration só entra no repo.

const OPERACAO_CAMPO =
  '@request.auth.collectionName = "users" && (' +
  '@request.auth.role = "operador" || ' +
  '@request.auth.role = "gestor" || ' +
  '@request.auth.role = "gerente" || ' +
  '@request.auth.role = "coordenador" || ' +
  '@request.auth.role = "admin")';

// Escopo por place para update (campo do registro) — 1798000000.
const ESCOPO_PLACE_REGISTRO =
  '(@request.auth.place_id = "" || @request.auth.place_id = place_id || ' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin")';

// Escopo por place para create (campo do corpo da requisição).
const ESCOPO_PLACE_CORPO =
  '(@request.auth.place_id = "" || ' +
  '@request.auth.place_id = @request.body.place_id || ' +
  '@request.auth.role = "coordenador" || @request.auth.role = "admin")';

// Conta exata do Hub, como em place_media (1797600000): o papel dela
// (`pesquisador`) é de leitura na matriz e não ganha escrita genérica.
const SERVICO =
  '(@request.auth.collectionName = "users" && @request.auth.email = "hub-servico@jalapao-monitor.invalid")';

// Regras anteriores exatas da 1798000000 (down restaura estas).
const CREATE_ANTERIOR = `(${OPERACAO_CAMPO}) && ${ESCOPO_PLACE_CORPO}`;
const UPDATE_ANTERIOR = `(${OPERACAO_CAMPO}) && ${ESCOPO_PLACE_REGISTRO}`;

// order.place do /conta: pedido do turista, nascendo placed, sem
// sessão de tablet e com preço server-side positivo.
const CREATE_SERVICO =
  `(${SERVICO} && @request.body.source = "tourist_qr" && ` +
  '@request.body.state = "placed" && @request.body.session_id = "" && ' +
  `@request.body.unit_amount_cents > 0 && ${ESCOPO_PLACE_CORPO})`;

// order.cancel do /conta: só placed|confirmed -> cancelled. Todo campo
// fora de state/cancelled_at é imutável para o serviço: ausente do
// corpo (`:isset = false`, o patch do Hub só manda state/cancelled_at)
// ou igual ao registro atual.
const CAMPOS_IMUTAVEIS = [
  "order_ref",
  "folio_ref",
  "place_id",
  "session_id",
  "service",
  "service_date",
  "covers",
  "item_label",
  "unit_amount_cents",
  "cutoff_at",
  "notes",
  "source",
  "placed_at",
  "confirmed_at",
  "fulfilled_at",
];
const IMUTAVEL = CAMPOS_IMUTAVEIS.map(
  (campo) =>
    `(@request.body.${campo}:isset = false || @request.body.${campo} = ${campo})`,
).join(" && ");

const UPDATE_SERVICO =
  `(${SERVICO} && (state = "placed" || state = "confirmed") && ` +
  `@request.body.state = "cancelled" && ${IMUTAVEL} && ${ESCOPO_PLACE_REGISTRO})`;

const CREATE_NOVO = `(${CREATE_ANTERIOR}) || ${CREATE_SERVICO}`;
const UPDATE_NOVO = `(${UPDATE_ANTERIOR}) || ${UPDATE_SERVICO}`;

function aplicar(app, createRule, updateRule) {
  let col;
  try {
    col = app.findCollectionByNameOrId("meal_order");
  } catch (_) {
    return; // coleção ainda não existe neste ambiente
  }
  col.createRule = createRule;
  col.updateRule = updateRule;
  app.save(col);
}

migrate(
  (app) => aplicar(app, CREATE_NOVO, UPDATE_NOVO),
  (app) => aplicar(app, CREATE_ANTERIOR, UPDATE_ANTERIOR),
);

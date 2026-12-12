/// <reference path="../pb_data/types.d.ts" />

// SEC-1: catálogo de preços (`ticket_products`) e cardápio (`menu_items`)
// só podem ser criados/alterados por usuário autenticado com papel de
// gestão. Antes, create/update eram anônimos: qualquer pessoa alterava
// preços. Leitura continua pública (preço é informação ao visitante).
// Exclusão segue proibida (desativar com active=false).
// Idempotente: só reescreve as regras.

const GESTAO =
  '@request.auth.collectionName = "users" && ' +
  '(@request.auth.role = "gestor" || @request.auth.role = "coordenador" || @request.auth.role = "admin")';

migrate(
  (app) => {
    for (const name of ["ticket_products", "menu_items"]) {
      let col;
      try {
        col = app.findCollectionByNameOrId(name);
      } catch (_) {
        continue; // coleção ainda não existe neste ambiente
      }
      col.createRule = GESTAO;
      col.updateRule = GESTAO;
      app.save(col);
    }
  },
  (app) => {
    for (const name of ["ticket_products", "menu_items"]) {
      let col;
      try {
        col = app.findCollectionByNameOrId(name);
      } catch (_) {
        continue;
      }
      col.createRule = "";
      col.updateRule = "";
      app.save(col);
    }
  },
);

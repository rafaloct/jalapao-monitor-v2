/// <reference path="../pb_data/types.d.ts" />

// Reconciliação de drift — auditoria em docs/operations/POCKETBASE_MIGRATION_AUDIT.md.
//
// `Visitsas` (V maiúsculo) é uma collection órfã do snapshot 1791517999:
// provável criação acidental via admin UI (nome fora do padrão snake_case),
// sem nenhum consumidor em lib/, hub/ ou ops/, e com todas as regras null
// (inacessível até para clientes autenticados). Não consta em
// docs/POCKETBASE_SCHEMA.md.
//
// Guarda destrutiva: a collection só é removida quando está vazia. Se houver
// registros (ex.: dados de campo gravados por engano), a migration mantém a
// collection e registra WARN — a remoção com dados fica decisão humana.
//
// `fluxo_turistico` (legado v1) NÃO é tocada: pode conter dados reais do
// teste de campo de 2026-03-25. Remoção exige decisão do mantenedor (#manual).
migrate((app) => {
  let col;
  try {
    col = app.findCollectionByNameOrId("Visitsas");
  } catch (_) {
    return; // já removida / ambiente sem a collection — nada a fazer
  }

  const recs = app.findRecordsByFilter(col.id, "id != ''", "", 1, 0);
  if (recs.length > 0) {
    try {
      app.logger().Warn(
        "migration reconcile_drop_visitsas: collection `Visitsas` não está vazia — remoção adiada para decisão humana",
      );
    } catch (_) {}
    return;
  }

  app.delete(col);
}, (app) => {
  // Down: recria a estrutura original de `Visitsas` (vazia), conforme o
  // snapshot 1791517999. Não restaura dados — por isso o up só remove vazia.
  try {
    app.findCollectionByNameOrId("Visitsas");
    return; // já existe
  } catch (_) {}

  const col = new Collection({
    type: "base",
    name: "Visitsas",
    fields: [
      { name: "pax_qty", type: "number", required: false },
      {
        name: "status",
        type: "select",
        required: false,
        maxSelect: 1,
        values: ["fila", "agua", "concluido"],
      },
      { name: "arrival_time", type: "date", required: false },
      { name: "entry_time", type: "date", required: false },
      { name: "exit_time", type: "date", required: false },
      { name: "is_synced", type: "bool", required: false },
    ],
  });
  app.save(col);
});

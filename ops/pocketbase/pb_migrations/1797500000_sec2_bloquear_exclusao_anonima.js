/// <reference path="../pb_data/types.d.ts" />

// SEC-2: fecha a exclusão de registros por quem não é da coordenação.
//
// Observado em produção (14/12/2026, leitura de _collections):
//   - visits.deleteRule = ""        → qualquer pessoa, sem login, apagava filas/visitas
//   - reservations.deleteRule = ""  → idem para reservas
//   - places.deleteRule = '@request.auth.id != ""' → qualquer conta (inclusive
//     uma criada pelo cadastro aberto de `users`, que não define papel)
//     apagava locais
//
// Nem o app (outbox só faz create/update) nem o Hub apagam esses registros
// pela API; o seed de CI usa superuser. Então esta migration não muda
// nenhum fluxo de campo. Apagar passa a ser:
//   - visits / reservations: só superuser (correção = status `removido` /
//     `cancelada`, que preserva a trilha);
//   - places: só coordenador/admin (arquivar com status continua sendo o
//     caminho normal).
//
// Leitura/escrita anônimas das collections de dados continuam abertas — isso
// é a fase seguinte (credencial por tablet), fora do escopo desta migration.
// Idempotente: só reescreve as regras.

const COORDENACAO =
  '@request.auth.collectionName = "users" && ' +
  '(@request.auth.role = "coordenador" || @request.auth.role = "admin")';

const NOVO = {
  visits: null,
  reservations: null,
  places: COORDENACAO,
};

const ANTERIOR = {
  visits: "",
  reservations: "",
  places: '@request.auth.id != ""',
};

function aplicar(app, regras) {
  for (const [name, rule] of Object.entries(regras)) {
    let col;
    try {
      col = app.findCollectionByNameOrId(name);
    } catch (_) {
      continue; // coleção ainda não existe neste ambiente
    }
    col.deleteRule = rule;
    app.save(col);
  }
}

migrate(
  (app) => aplicar(app, NOVO),
  (app) => aplicar(app, ANTERIOR),
);

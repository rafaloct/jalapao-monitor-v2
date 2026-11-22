/// <reference path="../pb_data/types.d.ts" />

// AUD-5: CLPI (aprovacao comunitaria obrigatoria no pending -> active) e
// segregacao de dados comunitarios (pontos_mapa_falado.geojson, audios, TCLEs)
// em estrutura isolada da camada publica, alinhada ao bucket WORM da AWS-2.
//
// Fundamentacao normativa verificada (docs/research/NORMAS-VERIFICADAS-JALAPAO.md):
// - Convencao n. 169 da OIT (Decreto 10.088/2019): Consulta Livre, Previa e Informada.
// - Lei Federal n. 15.180/2025, art. 2o, VIII e art. 3o, II: participacao ativa de
//   povos e comunidades tradicionais na gestao do turismo comunitario.
// - LGPD (Lei 13.709/2018), arts. 6o e 11: dados sensiveis de comunidades tradicionais
//   exigem segregacao estrita, controle de acesso e bloqueio de residencias privadas.
// - IN SECTUR-TO n. 002/2022 (DOE-TO 6.091, 19/05/2022), art. 2o, paragrafo unico:
//   isencao expressa de CADASTUR para associacoes quilombolas (Mumbuca, Rio Novo,
//   Carrapato, Boa Esperanca, Prata) e condutores locais — nunca bloquear por CADASTUR.
//
// Invariantes:
// - Collections `visits`, `place_visits`, `reservations`, `normative_capacities` e
//   `manual_adjustment_events` permanecem intocadas.
// - Todos os campos adicionados em `places` sao opcionais (`required: false`),
//   mantendo 100% de retrocompatibilidade com registros existentes e seed de CI.
// - Transicao `pending -> active` (ou criacao direta como `active` via API publica)
//   exige papel autenticado + registro de aprovacao comunitaria CLPI + bloqueio
//   explicito de residencias privadas / dados restritos.
// - `community_approvals` e `community_vault_manifest` sao estritamente append-only
//   (`updateRule: null`, `deleteRule: null`), alinhados ao modelo WORM da AWS-2.
// - `community_vault_manifest` tem leitura/escrita restritas a lideranca comunitaria,
//   coordenador e admin — ZERO exposicao na camada publica.

const COMMUNITY_ROLE = "lideranca_comunitaria";

const CLPI_AUTHORIZED_ROLES_EXPR =
  '(@request.auth.id != "" && (@request.auth.role = "lideranca_comunitaria" || @request.auth.role = "coordenador" || @request.auth.role = "gestor" || @request.auth.role = "admin"))';

const VAULT_AUTHORIZED_ROLES_EXPR =
  '(@request.auth.id != "" && (@request.auth.role = "lideranca_comunitaria" || @request.auth.role = "coordenador" || @request.auth.role = "admin"))';

// Regra de leitura de `places`: camada publica nunca ve residencias privadas
// bloqueadas nem pontos comunitarios restritos.
const PLACES_PUBLIC_VISIBILITY_RULE =
  '(public_layer_visibility != "blocked_private_residence" && public_layer_visibility != "restricted_community") || ' +
  VAULT_AUTHORIZED_ROLES_EXPR;

// Regra de aprovacao CLPI no body para criacao direta como `active`.
const BODY_HAS_CLPI_APPROVAL_EXPR =
  '(@request.body.community_approval_status = "approved" && ' +
  '@request.body.community_association_id != "" && ' +
  '@request.body.community_approved_by != "" && ' +
  '@request.body.community_approved_at != "" && ' +
  '@request.body.community_approval_record_id != "")';

// Regra de aprovacao CLPI ja persistida no registro (sem rebaixamento/veto no body).
const RECORD_HAS_CLPI_APPROVAL_EXPR =
  '(community_approval_status = "approved" && ' +
  'community_association_id != "" && ' +
  'community_approved_by != "" && ' +
  'community_approved_at != "" && ' +
  'community_approval_record_id != "" && ' +
  '@request.body.community_approval_status != "pending" && ' +
  '@request.body.community_approval_status != "rejected" && ' +
  '@request.body.community_approval_status != "not_required")';

// Criacao de `places`:
// - status "pending" segue aberto para cadastro em campo (tablets offline).
// - qualquer criacao direta como "active" (tentativa de bypass do funil) exige
//   autenticacao + registro CLPI completo + visibilidade nao bloqueada.
const PLACES_CREATE_RULE =
  '(@request.body.status != "active") || (' +
  CLPI_AUTHORIZED_ROLES_EXPR +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && ' +
  BODY_HAS_CLPI_APPROVAL_EXPR +
  ")";

// Atualizacao de `places`:
// - alteracoes que NAO promovem para `active` (ou ajustes operacionais em registro
//   ja `active` que nao alteram status nem tentam publicar residencia privada) seguem
//   compativeis;
// - qualquer transicao `pending -> active` (ou `approved`/`rejected`/`archived` -> `active`)
//   exige obrigatoriamente autenticacao + ausencia de veto/bloqueio de residencia privada +
//   registro formal de aprovacao comunitaria CLPI (associacao + representante/ata +
//   timestamp + id do registro em `community_approvals`).
const PLACES_UPDATE_RULE =
  '(@request.body.status != "active" || status = "active") || (' +
  CLPI_AUTHORIZED_ROLES_EXPR +
  ' && public_layer_visibility != "blocked_private_residence"' +
  ' && @request.body.public_layer_visibility != "blocked_private_residence"' +
  ' && public_layer_visibility != "restricted_community"' +
  ' && @request.body.public_layer_visibility != "restricted_community"' +
  ' && community_approval_status != "rejected"' +
  ' && @request.body.community_approval_status != "rejected"' +
  " && (" +
  BODY_HAS_CLPI_APPROVAL_EXPR +
  " || " +
  RECORD_HAS_CLPI_APPROVAL_EXPR +
  "))";

const INITIAL_ASSOCIATIONS = [
  {
    slug: "ascofagaita",
    name: "ASCOFAGAITA — Associacao Comunitaria dos Agricultores Familiares e Extrativistas da Regiao do Formiga",
    territory: "Regiao do Rio Formiga / Prainhas Comunitarias",
    municipality: "Mateiros",
    legal_basis:
      "IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT",
    cadastur_exempt: true,
    cadastur_number: "",
    clpi_protocol_ref: "CLPI-ASCOFAGAITA-2026",
    is_active: true,
  },
  {
    slug: "povoado_do_prata",
    name: "Associacao Quilombola do Povoado do Prata",
    territory: "Comunidade Quilombola Povoado do Prata",
    municipality: "Sao Felix do Tocantins",
    legal_basis:
      "IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT",
    cadastur_exempt: true,
    cadastur_number: "",
    clpi_protocol_ref: "CLPI-PRATA-2026",
    is_active: true,
  },
  {
    slug: "quilombo_mumbuca",
    name: "Associacao Comunitaria dos Artesaos e Pequenos Produtores de Mateiros (Povoado Mumbuca)",
    territory: "Comunidade Quilombola Mumbuca",
    municipality: "Mateiros",
    legal_basis:
      "IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT",
    cadastur_exempt: true,
    cadastur_number: "",
    clpi_protocol_ref: "CLPI-MUMBUCA-2026",
    is_active: true,
  },
  {
    slug: "quilombo_rio_novo",
    name: "Associacao Quilombola do Rio Novo",
    territory: "Comunidade Quilombola Rio Novo",
    municipality: "Mateiros",
    legal_basis:
      "IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT",
    cadastur_exempt: true,
    cadastur_number: "",
    clpi_protocol_ref: "CLPI-RIO-NOVO-2026",
    is_active: true,
  },
  {
    slug: "quilombo_carrapato",
    name: "Associacao Quilombola do Carrapato",
    territory: "Comunidade Quilombola Carrapato",
    municipality: "Mateiros",
    legal_basis:
      "IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT",
    cadastur_exempt: true,
    cadastur_number: "",
    clpi_protocol_ref: "CLPI-CARRAPATO-2026",
    is_active: true,
  },
  {
    slug: "quilombo_boa_esperanca",
    name: "Associacao Quilombola de Boa Esperanca",
    territory: "Comunidade Quilombola Boa Esperanca",
    municipality: "Mateiros",
    legal_basis:
      "IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT",
    cadastur_exempt: true,
    cadastur_number: "",
    clpi_protocol_ref: "CLPI-BOA-ESPERANCA-2026",
    is_active: true,
  },
];

const PLACES_CLPI_FIELD_NAMES = [
  "requires_community_approval",
  "community_approval_status",
  "community_association_id",
  "community_approval_record_id",
  "community_approved_by",
  "community_approved_at",
  "public_layer_visibility",
];

function ensureField(collection, fieldDef) {
  if (!collection.fields.getByName(fieldDef.name)) {
    collection.fields.add(new Field(fieldDef));
    return true;
  }
  return false;
}

migrate(
  (app) => {
    // 1. Adicionar papel `lideranca_comunitaria` em `users.role` (estritamente aditivo)
    const users = app.findCollectionByNameOrId("users");
    const roleField = users.fields.getByName("role");
    if (roleField && Array.isArray(roleField.values)) {
      if (!roleField.values.includes(COMMUNITY_ROLE)) {
        roleField.values = [...roleField.values, COMMUNITY_ROLE];
        app.save(users);
      }
    }

    // 2. Adicionar campos CLPI + visibilidade publica em `places` e endurecer regras
    const places = app.findCollectionByNameOrId("places");
    ensureField(places, {
      name: "requires_community_approval",
      type: "bool",
      required: false,
    });
    ensureField(places, {
      name: "community_approval_status",
      type: "select",
      required: false,
      maxSelect: 1,
      values: ["not_required", "pending", "approved", "rejected"],
    });
    ensureField(places, {
      name: "community_association_id",
      type: "text",
      required: false,
      max: 80,
    });
    ensureField(places, {
      name: "community_approval_record_id",
      type: "text",
      required: false,
      max: 64,
    });
    ensureField(places, {
      name: "community_approved_by",
      type: "text",
      required: false,
      max: 160,
    });
    ensureField(places, {
      name: "community_approved_at",
      type: "date",
      required: false,
    });
    ensureField(places, {
      name: "public_layer_visibility",
      type: "select",
      required: false,
      maxSelect: 1,
      values: [
        "public_approved",
        "restricted_community",
        "blocked_private_residence",
      ],
    });

    places.listRule = PLACES_PUBLIC_VISIBILITY_RULE;
    places.viewRule = PLACES_PUBLIC_VISIBILITY_RULE;
    places.createRule = PLACES_CREATE_RULE;
    places.updateRule = PLACES_UPDATE_RULE;
    app.save(places);

    // 3. Criar collection `community_associations` (catalogo territorial sem exigir CADASTUR)
    let assocCol = null;
    try {
      assocCol = app.findCollectionByNameOrId("community_associations");
    } catch (_) {
      assocCol = null;
    }

    if (!assocCol) {
      assocCol = new Collection({
        type: "base",
        name: "community_associations",
        listRule: "",
        viewRule: "",
        createRule: VAULT_AUTHORIZED_ROLES_EXPR,
        updateRule: VAULT_AUTHORIZED_ROLES_EXPR,
        deleteRule: null,
        fields: [
          { name: "slug", type: "text", required: true, min: 3, max: 80 },
          { name: "name", type: "text", required: true, min: 3, max: 200 },
          { name: "territory", type: "text", required: true, min: 3, max: 200 },
          { name: "municipality", type: "text", required: true, min: 2, max: 120 },
          { name: "legal_basis", type: "text", required: true, min: 5, max: 300 },
          // IN SECTUR-TO 002/2022, art. 2o, P.U.: associacoes quilombolas sao isentas de CADASTUR.
          { name: "cadastur_exempt", type: "bool", required: false },
          { name: "cadastur_number", type: "text", required: false, max: 60 },
          { name: "clpi_protocol_ref", type: "text", required: false, max: 120 },
          { name: "is_active", type: "bool", required: false },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_community_assoc_slug ON community_associations (slug)",
        ],
      });
      app.save(assocCol);
    }

    // Seed idempotente das 6 associacoes territoriais reconhecidas
    for (const item of INITIAL_ASSOCIATIONS) {
      let existing = null;
      try {
        existing = app.findFirstRecordByData(
          "community_associations",
          "slug",
          item.slug,
        );
      } catch (_) {
        existing = null;
      }
      if (!existing) {
        const rec = new Record(assocCol);
        for (const key in item) {
          rec.set(key, item[key]);
        }
        app.save(rec);
      }
    }

    // 4. Criar collection append-only `community_approvals` (trilha imutavel CLPI)
    let approvalsCol = null;
    try {
      approvalsCol = app.findCollectionByNameOrId("community_approvals");
    } catch (_) {
      approvalsCol = null;
    }

    if (!approvalsCol) {
      approvalsCol = new Collection({
        type: "base",
        name: "community_approvals",
        // Metadados de governanca sem PII, sem TCLE bruto e sem coordenadas privadas.
        listRule: "",
        viewRule: "",
        createRule: CLPI_AUTHORIZED_ROLES_EXPR,
        // Imutabilidade estrita (append-only): revogacao gera novo registro `revoked`.
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: "idempotency_key",
            type: "text",
            required: true,
            min: 6,
            max: 120,
          },
          { name: "place_id", type: "text", required: true, min: 3, max: 64 },
          { name: "place_name", type: "text", required: true, min: 1, max: 160 },
          {
            name: "association_id",
            type: "text",
            required: true,
            min: 3,
            max: 80,
          },
          {
            name: "association_name",
            type: "text",
            required: true,
            min: 3,
            max: 200,
          },
          {
            name: "decision",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["approved", "rejected", "revoked"],
          },
          { name: "minutes_ref", type: "text", required: true, min: 3, max: 160 },
          {
            name: "tcle_vault_ref",
            type: "text",
            required: false,
            max: 256,
          },
          {
            name: "representative_role",
            type: "text",
            required: true,
            min: 3,
            max: 120,
          },
          { name: "cadastur_exempt", type: "bool", required: false },
          { name: "conditions", type: "text", required: false, max: 500 },
          { name: "public_projection_allowed", type: "bool", required: false },
          { name: "decided_at", type: "date", required: true },
          {
            name: "recorded_by_user_id",
            type: "text",
            required: true,
            min: 2,
            max: 120,
          },
          {
            name: "recorded_by_role",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["lideranca_comunitaria", "coordenador", "gestor", "admin"],
          },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_community_approvals_idempotency ON community_approvals (idempotency_key)",
          "CREATE INDEX idx_community_approvals_place ON community_approvals (place_id, decided_at DESC)",
          "CREATE INDEX idx_community_approvals_assoc ON community_approvals (association_id, decided_at DESC)",
        ],
      });
      app.save(approvalsCol);
    }

    // 5. Criar collection isolada `community_vault_manifest` (alinhada ao S3 Object Lock WORM da AWS-2)
    let vaultCol = null;
    try {
      vaultCol = app.findCollectionByNameOrId("community_vault_manifest");
    } catch (_) {
      vaultCol = null;
    }

    if (!vaultCol) {
      vaultCol = new Collection({
        type: "base",
        name: "community_vault_manifest",
        // ISOLAMENTO ESTRITO: ZERO acesso publico/anonimo/pesquisador/operador/turista.
        listRule: VAULT_AUTHORIZED_ROLES_EXPR,
        viewRule: VAULT_AUTHORIZED_ROLES_EXPR,
        // Apenas ativos explicitamente marcados `public_export_allowed = false` podem ser indexados.
        createRule:
          VAULT_AUTHORIZED_ROLES_EXPR +
          " && @request.body.public_export_allowed = false",
        // WORM append-only: proibido sobrescrever ou apagar via API.
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: "asset_id", type: "text", required: true, min: 6, max: 120 },
          {
            name: "association_id",
            type: "text",
            required: true,
            min: 3,
            max: 80,
          },
          {
            name: "asset_kind",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "pontos_mapa_falado_geojson",
              "audio_entrevista",
              "tcle_assinado",
              "ata_clpi",
              "marco_territorial_fundiario",
            ],
          },
          {
            name: "classification",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "private_worm",
              "restricted_community",
              "fundiario_fcp_incra",
            ],
          },
          { name: "public_export_allowed", type: "bool", required: false },
          { name: "contains_private_residence", type: "bool", required: false },
          { name: "contains_pii_or_voice", type: "bool", required: false },
          { name: "file_name", type: "text", required: true, min: 3, max: 200 },
          { name: "mime_type", type: "text", required: true, min: 3, max: 120 },
          { name: "sha256", type: "text", required: true, min: 64, max: 64 },
          {
            name: "storage_backend",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["local_segregated_vault", "aws_s3_object_lock_worm"],
          },
          {
            name: "storage_uri",
            type: "text",
            required: true,
            min: 8,
            max: 512,
          },
          {
            name: "worm_retention_mode",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["COMPLIANCE", "GOVERNANCE"],
          },
          { name: "worm_retain_until", type: "date", required: true },
          { name: "kms_key_alias", type: "text", required: false, max: 160 },
          {
            name: "approval_record_id",
            type: "text",
            required: false,
            max: 64,
          },
          { name: "recorded_at", type: "date", required: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_community_vault_asset_id ON community_vault_manifest (asset_id)",
          "CREATE INDEX idx_community_vault_assoc_kind ON community_vault_manifest (association_id, asset_kind)",
          "CREATE INDEX idx_community_vault_sha256 ON community_vault_manifest (sha256)",
        ],
      });
      app.save(vaultCol);
    }
  },
  (app) => {
    for (const name of [
      "community_vault_manifest",
      "community_approvals",
      "community_associations",
    ]) {
      try {
        const col = app.findCollectionByNameOrId(name);
        app.delete(col);
      } catch (_) {
        // ja removida
      }
    }

    try {
      const places = app.findCollectionByNameOrId("places");
      for (const fieldName of PLACES_CLPI_FIELD_NAMES) {
        if (places.fields.getByName(fieldName)) {
          places.fields.removeByName(fieldName);
        }
      }
      places.listRule = "";
      places.viewRule = "";
      places.createRule = "";
      places.updateRule = "";
      app.save(places);
    } catch (_) {
      // ignora se ausente
    }

    try {
      const users = app.findCollectionByNameOrId("users");
      const roleField = users.fields.getByName("role");
      if (roleField && Array.isArray(roleField.values)) {
        roleField.values = roleField.values.filter((v) => v !== COMMUNITY_ROLE);
        app.save(users);
      }
    } catch (_) {
      // ignora se ausente
    }
  },
);

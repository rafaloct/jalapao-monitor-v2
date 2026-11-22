/// <reference path="../pb_data/types.d.ts" />

// AUD-2: Schema — novos tipos territoriais (`praia_fluvial`, `barreira_controle`)
// e collection versionada `normative_capacities` (fonte unica de limite
// instantaneo + cota diaria + fonte normativa consumida por App Flutter e Hub).
//
// Fundamentacao normativa verificada (docs/research/NORMAS-VERIFICADAS-JALAPAO.md):
// - `praia_fluvial`: prainhas mapeadas com a ASCOFAGAITA e categoria explicita
//   na Lei Municipal de Dianopolis n. 1.558/2023, art. 3o, par. 1o, I, "b".
// - `barreira_controle`: postos de fiscalizacao/controle previstos no Decreto
//   Municipal de Mateiros n. 099/2026, art. 6o, IV e art. 10, II.
// - Dunas (600/dia: 200 manha + 400 tarde) e Serra do Espirito Santo (250/dia):
//   IN Naturatins n. 02/2024 (DOE-TO 6.574, 21/05/2024), arts. 3o, 4o e 5o.
//   INC 03/2021 e IN 010/2023 permanecem apenas como historico (`revogada`).
// - Cachoeira da Formiga (25 simultaneo) e fervedouros privados (10): marcados
//   explicitamente como `estimativa_operacional` ate conferencia da Licenca
//   Ambiental individual no Naturatins, eliminando divergencia 25 vs 100.
//
// Invariantes:
// - Contratos de eventos e collections `visits`, `place_visits`, `reservations`
//   e `users` permanecem intocados.
// - Seed e atualizacao de `places.type` sao 100% idempotentes.

const NEW_PLACE_TYPES = ["praia_fluvial", "barreira_controle"];

const ALL_PLACE_TYPES = [
  "fervedouro",
  "cachoeira",
  "restaurante",
  "pousada",
  "fazenda",
  "chacaras",
  "loja",
  "atrativo_cultural",
  "praia_fluvial",
  "barreira_controle",
];

const INITIAL_NORMATIVE_CAPACITIES = [
  {
    place_slug: "dunas-do-jalapao",
    aliases: ["dunas-do-jalapao", "dunas"],
    place_name: "Dunas do Jalapao",
    place_type: "atrativo_cultural",
    capacity_instantaneous: 0,
    capacity_daily: 300,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023",
    capacity_status: "revogada",
    managing_authority: "pej_naturatins",
    version: 1,
    effective_from: "2021-07-09 03:00:00.000Z",
    effective_until: "2023-10-31 02:59:59.000Z",
    is_active: false,
    notes: "Historico normativo revogado; preservado apenas para trilha de auditoria.",
  },
  {
    place_slug: "dunas-do-jalapao",
    aliases: ["dunas-do-jalapao", "dunas"],
    place_name: "Dunas do Jalapao",
    place_type: "atrativo_cultural",
    capacity_instantaneous: 0,
    capacity_daily: 500,
    capacity_shifts: [
      { shift: "manha", quota: 200, entry_window: "06:00-10:00", max_exit: "11:00" },
      { shift: "tarde", quota: 300, entry_window: "14:00-17:30", max_exit: "18:30" },
    ],
    max_pax_per_guide: 12,
    source_norm:
      "IN Naturatins n. 010/2023 (DOE-TO 6.441, 31/10/2023), art. 3o — REVOGADA pelo art. 10 da IN Naturatins n. 02/2024",
    capacity_status: "revogada",
    managing_authority: "pej_naturatins",
    version: 2,
    effective_from: "2024-01-01 03:00:00.000Z",
    effective_until: "2024-05-20 02:59:59.000Z",
    is_active: false,
    notes: "Historico normativo revogado; substituida pela IN Naturatins n. 02/2024.",
  },
  {
    place_slug: "dunas-do-jalapao",
    aliases: ["dunas-do-jalapao", "dunas"],
    place_name: "Dunas do Jalapao",
    place_type: "atrativo_cultural",
    capacity_instantaneous: 0,
    capacity_daily: 600,
    capacity_shifts: [
      { shift: "manha", quota: 200, entry_window: "06:00-10:00", max_exit: "11:00" },
      { shift: "tarde", quota: 400, entry_window: "14:00-17:30", max_exit: "18:30" },
    ],
    max_pax_per_guide: 12,
    source_norm:
      "IN Naturatins n. 02/2024 (DOE-TO 6.574, 21/05/2024), arts. 3o, 4o e 5o",
    capacity_status: "normativa_vigente",
    managing_authority: "pej_naturatins",
    version: 3,
    effective_from: "2024-05-21 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes:
      "Cota diaria vigente no PEJ: 600/dia (200 manha + 400 tarde; ate 15%/periodo desacompanhados; tolerancia 15 min).",
  },
  {
    place_slug: "serra-do-espirito-santo",
    aliases: ["serra-do-espirito-santo", "morro-do-espirito-santo"],
    place_name: "Serra do Espirito Santo",
    place_type: "atrativo_cultural",
    capacity_instantaneous: 0,
    capacity_daily: 200,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023",
    capacity_status: "revogada",
    managing_authority: "pej_naturatins",
    version: 1,
    effective_from: "2021-07-09 03:00:00.000Z",
    effective_until: "2023-10-31 02:59:59.000Z",
    is_active: false,
    notes: "Historico normativo revogado.",
  },
  {
    place_slug: "serra-do-espirito-santo",
    aliases: ["serra-do-espirito-santo", "morro-do-espirito-santo"],
    place_name: "Serra do Espirito Santo",
    place_type: "atrativo_cultural",
    capacity_instantaneous: 0,
    capacity_daily: 250,
    capacity_shifts: [
      { shift: "manha", quota: null, entry_window: "05:00-09:00", max_exit: null },
      { shift: "tarde", quota: null, entry_window: "14:00-16:00", max_exit: null },
    ],
    max_pax_per_guide: 12,
    source_norm:
      "IN Naturatins n. 010/2023 (DOE-TO 6.441, 31/10/2023), art. 3o — REVOGADA pelo art. 10 da IN Naturatins n. 02/2024",
    capacity_status: "revogada",
    managing_authority: "pej_naturatins",
    version: 2,
    effective_from: "2024-01-01 03:00:00.000Z",
    effective_until: "2024-05-20 02:59:59.000Z",
    is_active: false,
    notes: "Historico normativo revogado; substituida pela IN Naturatins n. 02/2024.",
  },
  {
    place_slug: "serra-do-espirito-santo",
    aliases: ["serra-do-espirito-santo", "morro-do-espirito-santo"],
    place_name: "Serra do Espirito Santo",
    place_type: "atrativo_cultural",
    capacity_instantaneous: 0,
    capacity_daily: 250,
    capacity_shifts: [
      { shift: "manha", quota: null, entry_window: "05:00-09:00", max_exit: null },
      { shift: "tarde", quota: null, entry_window: "14:00-16:00", max_exit: null },
    ],
    max_pax_per_guide: 12,
    source_norm:
      "IN Naturatins n. 02/2024 (DOE-TO 6.574, 21/05/2024), arts. 3o, 4o e 5o",
    capacity_status: "normativa_vigente",
    managing_authority: "pej_naturatins",
    version: 3,
    effective_from: "2024-05-21 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes: "Cota diaria vigente no PEJ: 250/dia (ate 15%/periodo desacompanhados).",
  },
  {
    place_slug: "cachoeira-da-velha",
    aliases: ["cachoeira-da-velha"],
    place_name: "Cachoeira da Velha",
    place_type: "cachoeira",
    capacity_instantaneous: 0,
    capacity_daily: 300,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023",
    capacity_status: "revogada",
    managing_authority: "apa_jalapao",
    version: 1,
    effective_from: "2021-07-09 03:00:00.000Z",
    effective_until: "2023-10-31 02:59:59.000Z",
    is_active: false,
    notes: "Referencia historica revogada; APA Jalapao sem cota diaria fixada na IN 02/2024.",
  },
  {
    place_slug: "cachoeira-da-velha",
    aliases: ["cachoeira-da-velha"],
    place_name: "Cachoeira da Velha",
    place_type: "cachoeira",
    capacity_instantaneous: 0,
    capacity_daily: 0,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "APA Jalapao — sem cota diaria vigente apos revogacao da INC 03/2021; limite de grupo: Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o",
    capacity_status: "estimativa_operacional",
    managing_authority: "apa_jalapao",
    version: 2,
    effective_from: "2024-05-21 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes: "Aguarda nova norma da APA Jalapao ou licenca ambiental individual.",
  },
  {
    place_slug: "prainha-do-rio-novo",
    aliases: ["prainha-do-rio-novo", "prainha-rio-novo"],
    place_name: "Prainha do Rio Novo",
    place_type: "praia_fluvial",
    capacity_instantaneous: 0,
    capacity_daily: 300,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023",
    capacity_status: "revogada",
    managing_authority: "apa_jalapao",
    version: 1,
    effective_from: "2021-07-09 03:00:00.000Z",
    effective_until: "2023-10-31 02:59:59.000Z",
    is_active: false,
    notes: "Referencia historica revogada; prainha na APA Jalapao.",
  },
  {
    place_slug: "prainha-do-rio-novo",
    aliases: ["prainha-do-rio-novo", "prainha-rio-novo"],
    place_name: "Prainha do Rio Novo",
    place_type: "praia_fluvial",
    capacity_instantaneous: 0,
    capacity_daily: 0,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "APA Jalapao — sem cota diaria vigente apos revogacao da INC 03/2021; tipo praia_fluvial (Dianopolis Lei 1.558/2023, art. 3o; territorio ASCOFAGAITA)",
    capacity_status: "estimativa_operacional",
    managing_authority: "apa_jalapao",
    version: 2,
    effective_from: "2024-05-21 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes: "Aguarda nova norma da APA Jalapao ou licenca ambiental/acordo comunitario.",
  },
  {
    place_slug: "cachoeira-da-formiga",
    aliases: ["cachoeira-da-formiga", "cachoeira-do-formiga"],
    place_name: "Cachoeira da Formiga",
    place_type: "cachoeira",
    capacity_instantaneous: 25,
    capacity_daily: 0,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "Estimativa operacional unificada (piloto de campo) — pendente conferencia da Licenca Ambiental individual no Naturatins (SNUC art. 15, par. 4o; Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)",
    capacity_status: "estimativa_operacional",
    managing_authority: "privado",
    version: 1,
    effective_from: "2026-11-22 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes:
      "Unifica o limite simultaneo em 25 banhistas entre app Flutter e Hub (elimina divergencia 25 vs 100) ate conferencia da Licenca Ambiental Naturatins.",
  },
  {
    place_slug: "fervedouro-da-ceica",
    aliases: ["fervedouro-da-ceica", "fervedouro-ceica"],
    place_name: "Fervedouro da Ceica",
    place_type: "fervedouro",
    capacity_instantaneous: 10,
    capacity_daily: 0,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins (Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)",
    capacity_status: "estimativa_operacional",
    managing_authority: "privado",
    version: 1,
    effective_from: "2026-11-22 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes:
      "Limite operacional simultaneo na agua (ciclo de referencia 20 min); nao equivale a capacidade de suporte ambiental.",
  },
  {
    place_slug: "fervedouro-buritis",
    aliases: ["fervedouro-buritis", "fervedouro-do-buritis", "fervedouro-dos-buritis"],
    place_name: "Fervedouro Buritis",
    place_type: "fervedouro",
    capacity_instantaneous: 10,
    capacity_daily: 0,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins (Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)",
    capacity_status: "estimativa_operacional",
    managing_authority: "privado",
    version: 1,
    effective_from: "2026-11-22 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes:
      "Limite operacional simultaneo na agua (ciclo de referencia 20 min); unifica seletor, painel gestor e operacao.",
  },
  {
    place_slug: "fervedouro-beija-flor",
    aliases: ["fervedouro-beija-flor", "fervedouro-do-beija-flor"],
    place_name: "Fervedouro Beija-Flor",
    place_type: "fervedouro",
    capacity_instantaneous: 10,
    capacity_daily: 0,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "Estimativa operacional (piloto 06/09/2026, ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins",
    capacity_status: "estimativa_operacional",
    managing_authority: "privado",
    version: 1,
    effective_from: "2026-11-22 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes:
      "Limite operacional simultaneo na agua validado em piloto de campo; pendente conferencia da Licenca Ambiental Naturatins.",
  },
  {
    place_slug: "fervedouro-do-encanto",
    aliases: ["fervedouro-do-encanto", "fervedouro-encanto"],
    place_name: "Fervedouro do Encanto",
    place_type: "fervedouro",
    capacity_instantaneous: 10,
    capacity_daily: 0,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      "Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins",
    capacity_status: "estimativa_operacional",
    managing_authority: "privado",
    version: 1,
    effective_from: "2026-11-22 03:00:00.000Z",
    effective_until: "",
    is_active: true,
    notes:
      "Limite operacional simultaneo na agua; pendente conferencia da Licenca Ambiental Naturatins.",
  },
];

migrate(
  (app) => {
    // 1. Adicionar tipos `praia_fluvial` e `barreira_controle` em `places.type`
    const places = app.findCollectionByNameOrId("places");
    const typeField = places.fields.getByName("type");
    if (typeField) {
      const currentValues = Array.isArray(typeField.values)
        ? typeField.values.slice()
        : [];
      let changed = false;
      for (let i = 0; i < NEW_PLACE_TYPES.length; i++) {
        const t = NEW_PLACE_TYPES[i];
        if (currentValues.indexOf(t) === -1) {
          currentValues.push(t);
          changed = true;
        }
      }
      if (changed) {
        typeField.values = currentValues;
        app.save(places);
      }
    }

    // 2. Criar collection versionada `normative_capacities` (idempotente)
    let capCol = null;
    try {
      capCol = app.findCollectionByNameOrId("normative_capacities");
    } catch (_) {
      capCol = null;
    }

    if (!capCol) {
      capCol = new Collection({
        type: "base",
        name: "normative_capacities",
        listRule: "",
        viewRule: "",
        createRule:
          '@request.auth.id != "" && (@request.auth.role = "coordenador" || @request.auth.role = "admin" || @request.auth.role = "gestor")',
        updateRule:
          '@request.auth.id != "" && (@request.auth.role = "coordenador" || @request.auth.role = "admin" || @request.auth.role = "gestor")',
        deleteRule: null,
        fields: [
          { name: "place_id", type: "text", required: false },
          { name: "place_slug", type: "text", required: true },
          { name: "aliases", type: "json", required: false },
          { name: "place_name", type: "text", required: true },
          {
            name: "place_type",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ALL_PLACE_TYPES,
          },
          { name: "capacity_instantaneous", type: "number", required: false, min: 0 },
          { name: "capacity_daily", type: "number", required: false, min: 0 },
          { name: "capacity_shifts", type: "json", required: false },
          { name: "max_pax_per_guide", type: "number", required: false, min: 0 },
          { name: "source_norm", type: "text", required: true },
          {
            name: "capacity_status",
            type: "select",
            required: true,
            maxSelect: 1,
            values: [
              "normativa_vigente",
              "licenca_ambiental",
              "estimativa_operacional",
              "revogada",
            ],
          },
          {
            name: "managing_authority",
            type: "select",
            required: false,
            maxSelect: 1,
            values: [
              "pej_naturatins",
              "apa_jalapao",
              "municipio_mateiros",
              "municipio_sao_felix",
              "comunidade_ascofagaita",
              "privado",
            ],
          },
          { name: "version", type: "number", required: true, min: 1, onlyInt: true },
          { name: "effective_from", type: "date", required: true },
          { name: "effective_until", type: "date", required: false },
          { name: "is_active", type: "bool", required: false },
          { name: "notes", type: "text", required: false },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_normative_capacities_slug_version ON normative_capacities (place_slug, version)",
          "CREATE INDEX idx_normative_capacities_active ON normative_capacities (is_active, place_slug)",
        ],
      });
      app.save(capCol);
    }

    // 3. Seed idempotente dos registros normativos/operacionais versionados
    for (let i = 0; i < INITIAL_NORMATIVE_CAPACITIES.length; i++) {
      const row = INITIAL_NORMATIVE_CAPACITIES[i];
      let existing = null;
      try {
        existing = app.findFirstRecordByFilter(
          "normative_capacities",
          "place_slug = {:slug} && version = {:ver}",
          { slug: row.place_slug, ver: row.version },
        );
      } catch (_) {
        existing = null;
      }
      if (existing) continue;

      const rec = new Record(capCol);
      rec.set("place_id", "");
      rec.set("place_slug", row.place_slug);
      rec.set("aliases", row.aliases);
      rec.set("place_name", row.place_name);
      rec.set("place_type", row.place_type);
      rec.set("capacity_instantaneous", row.capacity_instantaneous);
      rec.set("capacity_daily", row.capacity_daily);
      rec.set("capacity_shifts", row.capacity_shifts);
      rec.set("max_pax_per_guide", row.max_pax_per_guide);
      rec.set("source_norm", row.source_norm);
      rec.set("capacity_status", row.capacity_status);
      rec.set("managing_authority", row.managing_authority);
      rec.set("version", row.version);
      rec.set("effective_from", row.effective_from);
      if (row.effective_until) {
        rec.set("effective_until", row.effective_until);
      }
      rec.set("is_active", row.is_active);
      rec.set("notes", row.notes);
      app.save(rec);
    }
  },
  (app) => {
    // Down: remover `normative_capacities`
    try {
      const capCol = app.findCollectionByNameOrId("normative_capacities");
      app.delete(capCol);
    } catch (_) {
      // ja removida
    }

    // Down: remover novos valores de `places.type` somente se nenhum registro os utiliza
    try {
      const places = app.findCollectionByNameOrId("places");
      const inUse = app.findRecordsByFilter(
        places.id,
        'type = "praia_fluvial" || type = "barreira_controle"',
        "",
        1,
        0,
      );
      if (inUse.length > 0) {
        try {
          app.logger().Warn(
            "migration aud2_place_types_and_capacity_limits down: ha registros em `places` usando praia_fluvial/barreira_controle — valores mantidos",
          );
        } catch (_) {}
        return;
      }
      const typeField = places.fields.getByName("type");
      if (typeField && Array.isArray(typeField.values)) {
        typeField.values = typeField.values.filter(
          (v) => NEW_PLACE_TYPES.indexOf(v) === -1,
        );
        app.save(places);
      }
    } catch (_) {}
  },
);

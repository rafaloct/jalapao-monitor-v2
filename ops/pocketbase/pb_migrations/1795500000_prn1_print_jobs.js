/// <reference path="../pb_data/types.d.ts" />

// PRN-01: Collection append-only `print_jobs` — trilha imutavel do ciclo de
// vida dos jobs de impressao termica (contrato docs/contracts/payment-print-events.md,
// spec docs/contracts/printer-adapter.md).
//
// Cada linha e um EVENTO do job (`requested`/`completed`/`failed`/`corrected`),
// nao o estado mutavel — a reconciliacao do servidor deriva o estado corrente
// por `job_ref` (o shadow ingest mapeia entity "print" -> print_job/job_ref).
//
// Invariantes:
// - Append-only estrito (`updateRule: null`, `deleteRule: null`): nenhum
//   evento pode ser editado ou apagado via API.
// - `idempotency_key` UNIQUE deduplica replay da outbox do tablet (o tablet
//   emite `pev_*` por evento; retry fisico de envio nao duplica a trilha).
// - Falha fisica NAO altera o documento de origem — reenvio e job novo com
//   o mesmo `reprint_count` (payment-print-events.md §4.2).
// - Campos de endereco do periferico (host/MAC/devicePath) NUNCA existem
//   aqui — sao configuracao local do tablet (printer-adapter.md §3 regra 1).
// - Migration 100% idempotente (up/down seguros).

migrate(
  (app) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId("print_jobs");
    } catch (_) {
      col = null;
    }

    if (!col) {
      col = new Collection({
        type: "base",
        name: "print_jobs",
        // Leitura aberta para o Hub/sombra (mesmo modelo das demais
        // collections operacionais); escrita append-only pelos tablets.
        listRule: "",
        viewRule: "",
        createRule: "",
        // Imutabilidade estrita: a trilha do job nao se edita nem se apaga.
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
          {
            name: "event",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["requested", "completed", "failed", "corrected"],
          },
          {
            // `prj_*` — identidade do job logico no dominio.
            name: "job_ref",
            type: "text",
            required: true,
            min: 4,
            max: 80,
          },
          {
            name: "document_kind",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["receipt", "queue_ticket"],
          },
          {
            // Referencia opaca ao documento de origem (`rcp_*` etc.).
            name: "linked_ref",
            type: "text",
            required: true,
            min: 1,
            max: 120,
          },
          {
            // `prn_*` do vinculo logico — NUNCA endereco fisico.
            name: "printer_ref",
            type: "text",
            required: false,
            max: 80,
          },
          {
            // Vias de reimpressao do documento de origem (0 = primeira via).
            // FIX-PRINT-01: `required:false` — o validador `required` do
            // PocketBase (ozzo) trata numero zero como vazio, e `0` e valor
            // legitimo (primeira via). O contrato §3 define o campo como
            // derivado pelo servidor na API v1 — no modo interim o tablet
            // envia o valor observado; a omissao resolve para 0. `min`/
            // `onlyInt` continuam rejeitando negativo/fracionario.
            name: "reprint_count",
            type: "number",
            required: false,
            min: 0,
            onlyInt: true,
          },
          {
            name: "session_id",
            type: "text",
            required: false,
            max: 80,
          },
          {
            name: "place_id",
            type: "text",
            required: false,
            max: 80,
          },
          {
            name: "device_id",
            type: "text",
            required: false,
            max: 80,
          },
          {
            // Espelho 1:1 de print_job.error_kind — so o observavel.
            name: "error_kind",
            type: "select",
            required: false,
            maxSelect: 1,
            values: [
              "paper_jam",
              "paper_out",
              "printer_offline",
              "timeout",
              "adapter_error",
            ],
          },
          {
            // Detalhe tecnico curto, sem PII (spec §5 regra 1).
            name: "detail",
            type: "text",
            required: false,
            max: 240,
          },
          {
            name: "occurred_at",
            type: "date",
            required: true,
          },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_print_jobs_idempotency ON print_jobs (idempotency_key)",
          "CREATE INDEX idx_print_jobs_job_ref ON print_jobs (job_ref, occurred_at)",
          "CREATE INDEX idx_print_jobs_place ON print_jobs (place_id, occurred_at DESC)",
        ],
      });
      app.save(col);
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("print_jobs");
      app.delete(col);
    } catch (_) {
      // ja removida
    }
  },
);

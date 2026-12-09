/// <reference path="../pb_data/types.d.ts" />

// FIX-PRINT-01: relaxa `required` dos contadores derivados pelo servidor.
//
// Causa raiz observada no walkthrough em staging (2026-12-07): o validador
// `required` do PocketBase (ozzo-validation) trata numero zero como "em
// branco". Campos `number` com `required:true` + `min:0` rejeitam justamente
// o valor mais comum — `reprint_count:0` da primeira via e `reopen_count:0`
// do primeiro fechamento — com `validation_required` no POST.
//
// Semantica do contrato preservada (`payment-print-events.md` §3): o campo e
// "derivado pelo servidor, nunca proposto pelo cliente" na API v1. No modo
// interim (eventos append-only gravados pelo tablet) o cliente envia o valor
// observado no documento local — o servidor nao tem o documento canonico
// para derivar sem corromper a trilha, entao nenhum hook de derivacao e
// instalado aqui; a derivacao passa a valer quando a API de comandos
// assumir (gap #116). Omissao pelo cliente resolve para o default 0 e
// `min`/`onlyInt` continuam rejeitando negativo/fracionario.
//
// Cobre ambientes que ja aplicaram as migrations originais (staging tem
// `print_jobs`); `receipts`/`daily_closes` sao relaxados somente se ja
// existirem (corrida de deploy posterior). Idempotente (up/down seguros).

migrate(
  (app) => {
    const targets = [
      ["print_jobs", "reprint_count"],
      ["receipts", "reprint_count"],
      ["daily_closes", "reopen_count"],
    ];
    for (const [colName, fieldName] of targets) {
      let col = null;
      try {
        col = app.findCollectionByNameOrId(colName);
      } catch (_) {
        col = null;
      }
      if (!col) continue;
      const field = col.fields.getByName(fieldName);
      if (field && field.required) {
        field.required = false;
        app.save(col);
      }
    }
  },
  (app) => {
    const targets = [
      ["print_jobs", "reprint_count"],
      ["receipts", "reprint_count"],
      ["daily_closes", "reopen_count"],
    ];
    for (const [colName, fieldName] of targets) {
      let col = null;
      try {
        col = app.findCollectionByNameOrId(colName);
      } catch (_) {
        col = null;
      }
      if (!col) continue;
      const field = col.fields.getByName(fieldName);
      if (field && !field.required) {
        field.required = true;
        app.save(col);
      }
    }
  },
);

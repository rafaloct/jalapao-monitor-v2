/// <reference path="../pb_data/types.d.ts" />

// IMG-1: foto do atrativo — places.image.
//
// Motivacao de campo: a descoberta da regiao no celular do turista e textual;
// uma foto pequena por atrativo aumenta atratividade e conversao de fluxo.
// O campo e a PORTA DE ENTRADA dupla da imagem:
//   - manual: painel admin do PocketBase (/_) — upload nativo de arquivo;
//   - api/MCP: POST multipart em /api/collections/places/records/{id}
//     (ver ops/pocketbase/upload-place-image.sh).
// thumbs 160x160 (linha da lista) e 480x480 (detalhe futuro) sao gerados
// on-the-fly pelo PocketBase na primeira requisicao.
//
// Degradacao: antes da migration ser aplicada (ou sem foto cadastrada) o
// campo simplesmente nao vem no registro — a projecao publica emite
// imageUrl null e a UI omite a miniatura. Nada quebra.
//
// Migration idempotente.
migrate(
  (app) => {
    let places = null;
    try {
      places = app.findCollectionByNameOrId("places");
    } catch (_) {
      places = null;
    }
    if (!places) return; // collection ausente — nada a fazer
    // fields é FieldsList (Go), não array JS: push/some de objeto literal
    // falha num banco novo ("could not convert [object Object] to
    // core.Field") — visto ao subir a VM GCP do zero em 2026-12-11.
    if (!places.fields.getByName("image")) {
      places.fields.add(
        new FileField({
          name: "image",
          required: false,
          maxSelect: 1,
          maxSize: 5242880,
          mimeTypes: ["image/jpeg", "image/png", "image/webp"],
          thumbs: ["160x160", "480x480"],
        }),
      );
      app.save(places);
    }
  },
  (app) => {
    // rollback: remove o campo
    try {
      const places = app.findCollectionByNameOrId("places");
      if (places.fields.getByName("image")) {
        places.fields.removeByName("image");
        app.save(places);
      }
    } catch (_) {}
  },
);

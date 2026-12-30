/// <reference path="../pb_data/types.d.ts" />

// GAL-1 (#323): galeria de fotos do cadastro do local — places.gallery.
//
// Decisão do mantenedor (2026-12-18): galeria com até 5 fotos (opção (b) da
// issue), além da foto principal `places.image` (IMG-1), que não muda.
// O formulário do tablet (PlaceFormScreen) já aceitava até 5 fotos só em
// prévia local; agora elas sobem offline-first pela outbox (op P1, multipart
// `gallery+`) e o Hub usa a primeira da galeria como foto do atrativo quando
// não há `image`.
//
// Mesmos limites da foto principal: 5 MiB por arquivo,
// image/jpeg|png|webp e os thumbs do IMG-2 (o PocketBase só gera os
// tamanhos listados; outro ?thumb= devolve a original).
// Regras de acesso não mudam: escrita em `places` segue GESTAO_OU_LIDERANCA
// (SEC-3) — quem cadastra o local é quem sobe a galeria.
//
// Degradação: antes desta migration o campo não vem no registro e o Hub
// emite galeria vazia; a op de upload falha visível na outbox e retenta.
// Aplicar em produção é gate humano (backup antes), como as demais.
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
    if (!places.fields.getByName("gallery")) {
      places.fields.add(
        new FileField({
          name: "gallery",
          required: false,
          maxSelect: 5,
          maxSize: 5242880,
          mimeTypes: ["image/jpeg", "image/png", "image/webp"],
          thumbs: ["120x120", "160x160", "480x480", "600x400", "800x0"],
        }),
      );
      app.save(places);
    }
  },
  (app) => {
    // rollback: remove o campo (e os arquivos da galeria)
    try {
      const places = app.findCollectionByNameOrId("places");
      if (places.fields.getByName("gallery")) {
        places.fields.removeByName("gallery");
        app.save(places);
      }
    } catch (_) {}
  },
);

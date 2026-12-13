/// <reference path="../pb_data/types.d.ts" />

// IMG-2: miniaturas das fotos dos atrativos (places.image).
//
// O PocketBase só gera os tamanhos listados em `thumbs`; qualquer outro
// `?thumb=` devolve a ORIGINAL. A página pública pedia 600x400 (cartão) e
// recebia a foto inteira: 1,2 MB por cartão, 4,4 MB na lista e a primeira
// foto aos 21 s em Slow 4G (revisão de UX, W01/W02, 12/12/2026).
//
// Tamanhos, todos usados pelo hub: 120x120 (marcador do mapa e avatar do
// telão, MARKER_PHOTO_THUMB), 160x160 (Perto daqui), 480x480 (mantido),
// 600x400 (cartão, CARD_PHOTO_THUMB) e 800x0 (topo do detalhe,
// HERO_PHOTO_THUMB: largura 800, altura proporcional).
//
// Idempotente: só acrescenta os tamanhos que faltam.
const WANTED = ["120x120", "160x160", "480x480", "600x400", "800x0"];

migrate(
  (app) => {
    let places = null;
    try {
      places = app.findCollectionByNameOrId("places");
    } catch (_) {
      places = null;
    }
    if (!places) return;
    const field = places.fields.getByName("image");
    if (!field) return; // IMG-1 ainda não aplicada
    const current = Array.from(field.thumbs || []);
    const missing = WANTED.filter((t) => current.indexOf(t) < 0);
    if (missing.length === 0) return;
    field.thumbs = current.concat(missing);
    app.save(places);
  },
  (app) => {
    try {
      const places = app.findCollectionByNameOrId("places");
      const field = places.fields.getByName("image");
      if (!field) return;
      field.thumbs = ["160x160", "480x480"];
      app.save(places);
    } catch (_) {}
  },
);

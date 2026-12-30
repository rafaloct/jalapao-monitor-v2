/// Galeria do local por plataforma: nativo copia arquivos para os
/// documentos do app; web persiste os bytes em Hive/IndexedDB. A API
/// (`PlaceGallery`, `PlaceGalleryDraftStore`, `PlaceGalleryPhoto`) é a
/// mesma — quem chama não sabe em qual plataforma está.
library;

export 'place_gallery_stub.dart'
    if (dart.library.ffi) 'place_gallery_io.dart'
    if (dart.library.js_interop) 'place_gallery_web.dart';

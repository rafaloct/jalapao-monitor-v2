import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:path_provider/path_provider.dart';

import 'place_gallery_common.dart';

export 'place_gallery_common.dart';

/// Galeria nativa (tablet): foto escolhida é **copiada** para o diretório
/// de documentos do app (o path do `image_picker` é cache e some) e o
/// rascunho persiste em manifesto JSON. No navegador quem responde é
/// `place_gallery_web.dart` (bytes em Hive/IndexedDB), com a mesma API.
abstract final class PlaceGallery {
  static const int maxPhotos = 5;
  static const int maxSizeBytes = 5 * 1024 * 1024;
  static const Map<String, String> mimeByExtension = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
  };

  static String? extensionOf(String path) => PlaceGalleryCore.extensionOf(path);

  static String? sniffMime(List<int> head) => PlaceGalleryCore.sniffMime(head);

  static String canonicalExtension(String mimeType) =>
      PlaceGalleryCore.canonicalExtension(mimeType);

  static String uploadNameFor(String sha256Hex, String mimeType) =>
      PlaceGalleryCore.uploadNameFor(sha256Hex, mimeType);

  /// Valida um arquivo escolhido. Lança [PlaceGalleryException] com mensagem
  /// pronta para o operador — nada some em silêncio.
  static Future<({String sha256Hex, String mimeType, int sizeBytes})> inspect(
    File file,
  ) async {
    if (!await file.exists()) {
      throw const PlaceGalleryException(
        'Foto não encontrada no aparelho. Escolha de novo.',
      );
    }
    return PlaceGalleryCore.inspectBytes(await file.readAsBytes());
  }

  /// Prepara a fila de upload: valida, deduplica por hash e copia cada foto
  /// para [queueDir] com o nome determinístico. Devolve o payload da outbox.
  static Future<List<PlaceGalleryPhoto>> prepareQueue({
    required List<String> sourcePaths,
    required Directory queueDir,
  }) async {
    if (sourcePaths.length > maxPhotos) {
      throw const PlaceGalleryException(
        'Máximo de $maxPhotos fotos por local.',
      );
    }
    await queueDir.create(recursive: true);
    final seen = <String>{};
    final photos = <PlaceGalleryPhoto>[];
    for (final source in sourcePaths) {
      final info = await inspect(File(source));
      if (!seen.add(info.sha256Hex)) continue; // mesma foto duas vezes
      final uploadName = uploadNameFor(info.sha256Hex, info.mimeType);
      final dest = File('${queueDir.path}${Platform.pathSeparator}$uploadName');
      if (File(source).absolute.path != dest.absolute.path) {
        await File(source).copy(dest.path);
      }
      photos.add(
        PlaceGalleryPhoto(
          path: dest.path,
          uploadName: uploadName,
          sha256Hex: info.sha256Hex,
          mimeType: info.mimeType,
          sizeBytes: info.sizeBytes,
        ),
      );
    }
    return photos;
  }

  static Map<String, dynamic> outboxPayload({
    required String placeId,
    required List<PlaceGalleryPhoto> photos,
  }) => PlaceGalleryCore.outboxPayload(placeId: placeId, photos: photos);

  static List<PlaceGalleryPhoto> pendingUploads({
    required List<PlaceGalleryPhoto> queued,
    required List<String> remoteGalleryFileNames,
  }) => PlaceGalleryCore.pendingUploads(
    queued: queued,
    remoteGalleryFileNames: remoteGalleryFileNames,
  );

  /// Bytes de uma foto da fila/rascunho — o sink de sync e a prévia do
  /// formulário leem por aqui nas duas plataformas.
  static Future<Uint8List?> readPhotoBytes(String path) async {
    final file = File(path);
    if (!await file.exists()) return null;
    return file.readAsBytes();
  }
}

/// Rascunho persistente das fotos do formulário de cadastro: manifesto JSON
/// + cópias no diretório de documentos. Fechar o app/formulário e reabrir
/// recupera as fotos escolhidas; salvar o local limpa só o manifesto (as
/// cópias passam a ser os arquivos da fila de upload).
class PlaceGalleryDraftStore {
  final Directory _dir;

  PlaceGalleryDraftStore(this._dir);

  static Future<PlaceGalleryDraftStore> open() async {
    final docs = await getApplicationDocumentsDirectory();
    return PlaceGalleryDraftStore(
      Directory('${docs.path}${Platform.pathSeparator}place_gallery_draft'),
    );
  }

  File get _manifest => File('${_dir.path}${Platform.pathSeparator}draft.json');

  Future<List<String>> load() async {
    try {
      if (!await _manifest.exists()) return const [];
      final raw = jsonDecode(await _manifest.readAsString());
      if (raw is! List) return const [];
      final paths = raw.whereType<String>().toList();
      final existing = <String>[];
      for (final path in paths) {
        if (await File(path).exists()) existing.add(path);
      }
      return existing.take(PlaceGallery.maxPhotos).toList();
    } catch (_) {
      return const []; // manifesto ilegível não trava o cadastro
    }
  }

  Future<void> _saveManifest(List<String> paths) async {
    await _dir.create(recursive: true);
    await _manifest.writeAsString(jsonEncode(paths), flush: true);
  }

  /// Valida e copia a foto escolhida para o rascunho; devolve a lista nova.
  Future<List<String>> add(String sourcePath) async {
    final current = await load();
    if (current.length >= PlaceGallery.maxPhotos) {
      throw const PlaceGalleryException(
        'Máximo de ${PlaceGallery.maxPhotos} fotos permitidas',
      );
    }
    final info = await PlaceGallery.inspect(File(sourcePath));
    await _dir.create(recursive: true);
    final name = PlaceGallery.uploadNameFor(info.sha256Hex, info.mimeType);
    final dest = File('${_dir.path}${Platform.pathSeparator}$name');
    if (current.contains(dest.path)) return current; // já estava no rascunho
    if (File(sourcePath).absolute.path != dest.absolute.path) {
      await File(sourcePath).copy(dest.path);
    }
    final next = [...current, dest.path];
    await _saveManifest(next);
    return next;
  }

  Future<List<String>> removeAt(int index) async {
    final current = await load();
    if (index < 0 || index >= current.length) return current;
    final removed = current.removeAt(index);
    await _saveManifest(current);
    try {
      await File(removed).delete();
    } catch (_) {
      // arquivo já ausente — o manifesto é a fonte de verdade do rascunho
    }
    return current;
  }

  /// Limpa o manifesto após salvar o local. Não apaga as cópias: elas são os
  /// arquivos referenciados pela op de upload na outbox.
  Future<void> clear() async {
    try {
      if (await _manifest.exists()) await _manifest.delete();
    } catch (_) {}
  }

  /// Diretório da fila de upload de um local já salvo.
  Directory queueDirFor(String placeId) => Directory(
    '${_dir.parent.path}${Platform.pathSeparator}place_gallery_queue'
    '${Platform.pathSeparator}$placeId',
  );
}

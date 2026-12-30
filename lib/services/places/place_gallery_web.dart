import 'dart:convert';
import 'dart:typed_data';

import 'package:hive/hive.dart';
import 'package:http/http.dart' as http;

import 'place_gallery_common.dart';

export 'place_gallery_common.dart';

/// Galeria no navegador: não há arquivo local durável, então os bytes da
/// foto vivem numa box Hive (IndexedDB) sob o nome determinístico de
/// upload, e o `path` da foto é sintético (`web-gallery/gal_<hash>.jpg`).
///
/// - O `image_picker` web devolve uma blob URL efêmera: os bytes são lidos
///   na hora do `add` e persistidos — fechar a aba não perde o rascunho.
/// - A op da outbox referencia o path sintético; o sink lê os bytes da box
///   via [PlaceGallery.readPhotoBytes]. Limpar os dados do site antes do
///   sync apaga os bytes e a op falha visível (nunca sucesso silencioso).
/// - Teto prático: 5 fotos × 5 MiB em base64 no IndexedDB da origem.
abstract final class PlaceGallery {
  static const int maxPhotos = PlaceGalleryCore.maxPhotos;
  static const int maxSizeBytes = PlaceGalleryCore.maxSizeBytes;
  static const Map<String, String> mimeByExtension =
      PlaceGalleryCore.mimeByExtension;

  static const String _boxName = 'place_gallery_web';
  static const String _draftKey = 'draft_paths';

  static String? extensionOf(String path) => PlaceGalleryCore.extensionOf(path);
  static String? sniffMime(List<int> head) => PlaceGalleryCore.sniffMime(head);
  static String canonicalExtension(String mimeType) =>
      PlaceGalleryCore.canonicalExtension(mimeType);
  static String uploadNameFor(String sha256Hex, String mimeType) =>
      PlaceGalleryCore.uploadNameFor(sha256Hex, mimeType);

  static Future<Box<String>> _box() => Hive.openBox<String>(_boxName);

  static String _syntheticPath(String uploadName) => 'web-gallery/$uploadName';

  /// Lê os bytes de uma origem do picker (blob URL) ou de um path sintético
  /// já persistido. `null` quando a origem sumiu (blob revogada/aba nova).
  static Future<Uint8List?> readPhotoBytes(String path) async {
    if (path.startsWith('web-gallery/')) {
      final box = await _box();
      final raw = box.get(path.substring('web-gallery/'.length));
      if (raw == null) return null;
      try {
        return base64Decode(raw);
      } catch (_) {
        return null;
      }
    }
    try {
      final res = await http.get(Uri.parse(path));
      if (res.statusCode < 200 || res.statusCode >= 300) return null;
      return res.bodyBytes;
    } catch (_) {
      return null;
    }
  }

  static Future<({String sha256Hex, String mimeType, int sizeBytes})> inspect(
    Object source,
  ) async {
    final bytes = source is List<int>
        ? source
        : await readPhotoBytes(source.toString());
    if (bytes == null) {
      throw const PlaceGalleryException(
        'Foto não encontrada no navegador. Escolha de novo.',
      );
    }
    return PlaceGalleryCore.inspectBytes(bytes);
  }

  /// Valida, deduplica por hash e persiste os bytes na box. [queueDir] é
  /// aceito por paridade de API com o nativo e ignorado no web.
  static Future<List<PlaceGalleryPhoto>> prepareQueue({
    required List<String> sourcePaths,
    required Object queueDir,
  }) async {
    if (sourcePaths.length > maxPhotos) {
      throw const PlaceGalleryException(
        'Máximo de $maxPhotos fotos por local.',
      );
    }
    final box = await _box();
    final seen = <String>{};
    final photos = <PlaceGalleryPhoto>[];
    for (final source in sourcePaths) {
      final bytes = await readPhotoBytes(source);
      if (bytes == null) {
        throw const PlaceGalleryException(
          'Foto não encontrada no navegador. Escolha de novo.',
        );
      }
      final info = PlaceGalleryCore.inspectBytes(bytes);
      if (!seen.add(info.sha256Hex)) continue;
      final uploadName = uploadNameFor(info.sha256Hex, info.mimeType);
      await box.put(uploadName, base64Encode(bytes));
      photos.add(
        PlaceGalleryPhoto(
          path: _syntheticPath(uploadName),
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
}

/// Rascunho do formulário no navegador: manifesto + bytes na mesma box.
class PlaceGalleryDraftStore {
  PlaceGalleryDraftStore([Object? ignored]);

  static Future<PlaceGalleryDraftStore> open() async =>
      PlaceGalleryDraftStore();

  Future<List<String>> load() async {
    try {
      final box = await PlaceGallery._box();
      final raw = box.get(PlaceGallery._draftKey);
      if (raw == null) return const [];
      final paths = (jsonDecode(raw) as List).whereType<String>().toList();
      final existing = <String>[];
      for (final path in paths) {
        if (await PlaceGallery.readPhotoBytes(path) != null) {
          existing.add(path);
        }
      }
      return existing.take(PlaceGallery.maxPhotos).toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> _saveManifest(List<String> paths) async {
    final box = await PlaceGallery._box();
    await box.put(PlaceGallery._draftKey, jsonEncode(paths));
  }

  Future<List<String>> add(String sourcePath) async {
    final current = await load();
    if (current.length >= PlaceGallery.maxPhotos) {
      throw const PlaceGalleryException(
        'Máximo de ${PlaceGallery.maxPhotos} fotos permitidas',
      );
    }
    final bytes = await PlaceGallery.readPhotoBytes(sourcePath);
    if (bytes == null) {
      throw const PlaceGalleryException(
        'Foto não encontrada no navegador. Escolha de novo.',
      );
    }
    final info = PlaceGalleryCore.inspectBytes(bytes);
    final uploadName = PlaceGallery.uploadNameFor(
      info.sha256Hex,
      info.mimeType,
    );
    final path = PlaceGallery._syntheticPath(uploadName);
    if (current.contains(path)) return current;
    final box = await PlaceGallery._box();
    await box.put(uploadName, base64Encode(bytes));
    final next = [...current, path];
    await _saveManifest(next);
    return next;
  }

  Future<List<String>> removeAt(int index) async {
    final current = await load();
    if (index < 0 || index >= current.length) return current;
    final removed = current.removeAt(index);
    await _saveManifest(current);
    final box = await PlaceGallery._box();
    await box.delete(removed.substring('web-gallery/'.length));
    return current;
  }

  /// Limpa só o manifesto; os bytes ficam para a op de upload da outbox.
  Future<void> clear() async {
    final box = await PlaceGallery._box();
    await box.delete(PlaceGallery._draftKey);
  }

  /// Paridade de API com o nativo; no web a fila é a própria box.
  String queueDirFor(String placeId) => 'web-gallery-queue/$placeId';
}

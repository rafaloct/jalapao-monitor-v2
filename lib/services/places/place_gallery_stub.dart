import 'dart:typed_data';

import 'place_gallery_common.dart';

export 'place_gallery_common.dart';

abstract final class PlaceGallery {
  static const int maxPhotos = PlaceGalleryCore.maxPhotos;
  static const int maxSizeBytes = PlaceGalleryCore.maxSizeBytes;
  static const Map<String, String> mimeByExtension =
      PlaceGalleryCore.mimeByExtension;

  static String? extensionOf(String path) => PlaceGalleryCore.extensionOf(path);
  static String? sniffMime(List<int> head) => PlaceGalleryCore.sniffMime(head);
  static String canonicalExtension(String mimeType) =>
      PlaceGalleryCore.canonicalExtension(mimeType);
  static String uploadNameFor(String sha256Hex, String mimeType) =>
      PlaceGalleryCore.uploadNameFor(sha256Hex, mimeType);

  static Future<Uint8List?> readPhotoBytes(String path) async => null;

  static Future<({String sha256Hex, String mimeType, int sizeBytes})> inspect(
    Object source,
  ) => throw UnsupportedError('Galeria indisponível nesta plataforma.');

  static Future<List<PlaceGalleryPhoto>> prepareQueue({
    required List<String> sourcePaths,
    required Object queueDir,
  }) => throw UnsupportedError('Galeria indisponível nesta plataforma.');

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

class PlaceGalleryDraftStore {
  PlaceGalleryDraftStore([Object? ignored]);

  static Future<PlaceGalleryDraftStore> open() async =>
      PlaceGalleryDraftStore();

  Future<List<String>> load() async => const [];
  Future<List<String>> add(String sourcePath) =>
      throw UnsupportedError('Galeria indisponível nesta plataforma.');
  Future<List<String>> removeAt(int index) async => const [];
  Future<void> clear() async {}
  String queueDirFor(String placeId) => 'gallery-queue/$placeId';
}

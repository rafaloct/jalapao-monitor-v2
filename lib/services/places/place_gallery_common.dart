import 'package:crypto/crypto.dart';

/// Núcleo compartilhado da galeria do local (#323) — sem `dart:io`, para o
/// mesmo código compilar no tablet e no navegador.
///
/// Limites espelham o schema (`places.gallery`, migration
/// `1798500000_gal1_places_gallery`): até 5 arquivos, 5 MiB cada,
/// `image/jpeg|png|webp` conferidos por assinatura, não só pela extensão.
class PlaceGalleryException implements Exception {
  final String message;
  const PlaceGalleryException(this.message);
  @override
  String toString() => message;
}

class PlaceGalleryPhoto {
  final String path;
  final String uploadName;
  final String sha256Hex;
  final String mimeType;
  final int sizeBytes;

  const PlaceGalleryPhoto({
    required this.path,
    required this.uploadName,
    required this.sha256Hex,
    required this.mimeType,
    required this.sizeBytes,
  });

  Map<String, dynamic> toJson() => {
    'path': path,
    'upload_name': uploadName,
    'sha256': sha256Hex,
    'mime_type': mimeType,
    'size_bytes': sizeBytes,
  };

  static PlaceGalleryPhoto fromJson(Map<String, dynamic> json) =>
      PlaceGalleryPhoto(
        path: json['path'] as String,
        uploadName: json['upload_name'] as String,
        sha256Hex: json['sha256'] as String,
        mimeType: json['mime_type'] as String,
        sizeBytes: (json['size_bytes'] as num).toInt(),
      );
}

/// Regras puras da galeria, idênticas nas duas plataformas.
abstract final class PlaceGalleryCore {
  static const int maxPhotos = 5;
  static const int maxSizeBytes = 5 * 1024 * 1024;
  static const Map<String, String> mimeByExtension = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
  };

  static String? extensionOf(String path) {
    final name = path.split(RegExp(r'[/\\]')).last;
    final dot = name.lastIndexOf('.');
    if (dot < 0 || dot == name.length - 1) return null;
    return name.substring(dot + 1).toLowerCase();
  }

  /// MIME pela assinatura do arquivo; `null` se não for jpeg/png/webp.
  static String? sniffMime(List<int> head) {
    if (head.length >= 3 &&
        head[0] == 0xFF &&
        head[1] == 0xD8 &&
        head[2] == 0xFF) {
      return 'image/jpeg';
    }
    if (head.length >= 8 &&
        head[0] == 0x89 &&
        head[1] == 0x50 &&
        head[2] == 0x4E &&
        head[3] == 0x47) {
      return 'image/png';
    }
    if (head.length >= 12 &&
        String.fromCharCodes(head.sublist(0, 4)) == 'RIFF' &&
        String.fromCharCodes(head.sublist(8, 12)) == 'WEBP') {
      return 'image/webp';
    }
    return null;
  }

  static String canonicalExtension(String mimeType) => switch (mimeType) {
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
    _ => throw PlaceGalleryException('Formato não aceito: $mimeType'),
  };

  /// Nome determinístico de upload: o PocketBase acrescenta sufixo aleatório
  /// ao nome gravado, mas preserva o prefixo — é o que permite ao sink
  /// reconhecer, num retry, a foto que já subiu.
  static String uploadNameFor(String sha256Hex, String mimeType) =>
      'gal_${sha256Hex.substring(0, 16)}.${canonicalExtension(mimeType)}';

  /// Valida os bytes de uma foto escolhida. Lança [PlaceGalleryException]
  /// com mensagem pronta para o operador — nada some em silêncio.
  static ({String sha256Hex, String mimeType, int sizeBytes}) inspectBytes(
    List<int> bytes,
  ) {
    if (bytes.isEmpty) {
      throw const PlaceGalleryException('Foto vazia. Escolha outra foto.');
    }
    if (bytes.length > maxSizeBytes) {
      throw PlaceGalleryException(
        'Foto maior que ${maxSizeBytes ~/ (1024 * 1024)} MB '
        '(${(bytes.length / (1024 * 1024)).toStringAsFixed(1)} MB). '
        'Escolha uma foto menor.',
      );
    }
    final mime = sniffMime(bytes);
    if (mime == null) {
      throw const PlaceGalleryException(
        'Formato não aceito. Use foto JPEG, PNG ou WebP.',
      );
    }
    return (
      sha256Hex: sha256.convert(bytes).toString(),
      mimeType: mime,
      sizeBytes: bytes.length,
    );
  }

  static Map<String, dynamic> outboxPayload({
    required String placeId,
    required List<PlaceGalleryPhoto> photos,
  }) => {'place_id': placeId, 'files': photos.map((p) => p.toJson()).toList()};

  /// Fotos da fila que ainda **não** estão na galeria remota. O nome gravado
  /// pelo PocketBase preserva o prefixo `gal_<hash16>`, então a presença do
  /// prefixo em qualquer arquivo remoto marca a foto como já enviada
  /// (retry idempotente após ACK perdido).
  static List<PlaceGalleryPhoto> pendingUploads({
    required List<PlaceGalleryPhoto> queued,
    required List<String> remoteGalleryFileNames,
  }) {
    return queued.where((photo) {
      final prefix = photo.uploadName.split('.').first;
      return !remoteGalleryFileNames.any((name) => name.contains(prefix));
    }).toList();
  }
}

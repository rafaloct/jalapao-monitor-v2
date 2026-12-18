import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';

/// Galeria de fotos do cadastro do local (#323, decisão do mantenedor
/// 2026-12-18: galeria com até 5 fotos, não só a foto principal).
///
/// Desenho offline-first:
/// - foto escolhida é **copiada** para o diretório de documentos do app
///   (o path do `image_picker` é cache e some) e o rascunho persiste em
///   manifesto JSON — fechar/reabrir o formulário não perde as fotos;
/// - ao salvar, as fotos entram na outbox como op P1 (mídia) com o hash
///   SHA-256 no nome de upload (`gal_<hash16>.<ext>`); o sink envia
///   multipart `gallery+` (append) para `places.gallery` e, em retry após
///   ACK perdido, pula hashes já presentes na galeria remota — sem duplicar;
/// - limites espelham o schema (`places.gallery`, migration
///   `1798500000_gal1_places_gallery`): até 5 arquivos, 5 MiB cada,
///   `image/jpeg|png|webp` conferidos por assinatura, não só pela extensão.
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

abstract final class PlaceGallery {
  static const int maxPhotos = 5;
  static const int maxSizeBytes = 5 * 1024 * 1024;
  static const Map<String, String> mimeByExtension = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
  };

  static String? extensionOf(String path) {
    final name = path.split(Platform.pathSeparator).last;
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
    final size = await file.length();
    if (size == 0) {
      throw const PlaceGalleryException('Foto vazia. Escolha outra foto.');
    }
    if (size > maxSizeBytes) {
      throw PlaceGalleryException(
        'Foto maior que ${maxSizeBytes ~/ (1024 * 1024)} MB '
        '(${(size / (1024 * 1024)).toStringAsFixed(1)} MB). '
        'Escolha uma foto menor.',
      );
    }
    final bytes = await file.readAsBytes();
    final mime = sniffMime(bytes);
    if (mime == null) {
      throw const PlaceGalleryException(
        'Formato não aceito. Use foto JPEG, PNG ou WebP.',
      );
    }
    return (
      sha256Hex: sha256.convert(bytes).toString(),
      mimeType: mime,
      sizeBytes: size,
    );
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

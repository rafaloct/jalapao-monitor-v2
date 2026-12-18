import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/services/places/place_gallery.dart';

// #323 GAL-1: galeria do cadastro (até 5 fotos) offline-first.
// Imagens sintéticas mínimas por assinatura — nenhum dado real.

List<int> jpegBytes(int seed) => [0xFF, 0xD8, 0xFF, 0xE0, seed, 0xFF, 0xD9];
List<int> pngBytes(int seed) => [
  0x89,
  0x50,
  0x4E,
  0x47,
  0x0D,
  0x0A,
  0x1A,
  0x0A,
  seed,
];
List<int> webpBytes(int seed) => [
  ...'RIFF'.codeUnits,
  4,
  0,
  0,
  0,
  ...'WEBP'.codeUnits,
  seed,
];

void main() {
  late Directory tmp;

  setUp(() async {
    tmp = await Directory.systemTemp.createTemp('place_gallery_test');
  });
  tearDown(() async {
    if (await tmp.exists()) await tmp.delete(recursive: true);
  });

  Future<File> write(String name, List<int> bytes) async {
    final f = File('${tmp.path}/$name');
    await f.writeAsBytes(bytes, flush: true);
    return f;
  }

  group('validação (limites do schema places.gallery)', () {
    test('aceita jpeg/png/webp pela assinatura', () async {
      for (final (name, bytes, mime) in [
        ('a.jpg', jpegBytes(1), 'image/jpeg'),
        ('b.png', pngBytes(2), 'image/png'),
        ('c.webp', webpBytes(3), 'image/webp'),
      ]) {
        final info = await PlaceGallery.inspect(await write(name, bytes));
        expect(info.mimeType, mime);
        expect(info.sha256Hex, hasLength(64));
      }
    });

    test(
      'recusa formato fora de jpeg/png/webp mesmo com extensão .jpg',
      () async {
        final f = await write('fake.jpg', 'não é imagem'.codeUnits);
        expect(
          () => PlaceGallery.inspect(f),
          throwsA(isA<PlaceGalleryException>()),
        );
      },
    );

    test('recusa foto acima de 5 MiB com mensagem clara', () async {
      final f = await write('big.jpg', [
        ...jpegBytes(1),
        ...List.filled(PlaceGallery.maxSizeBytes, 0),
      ]);
      expect(
        () => PlaceGallery.inspect(f),
        throwsA(
          predicate<PlaceGalleryException>((e) => e.message.contains('5 MB')),
        ),
      );
    });

    test('recusa mais de 5 fotos na fila', () async {
      final paths = <String>[];
      for (var i = 0; i < 6; i++) {
        paths.add((await write('p$i.jpg', jpegBytes(i))).path);
      }
      expect(
        () => PlaceGallery.prepareQueue(
          sourcePaths: paths,
          queueDir: Directory('${tmp.path}/queue'),
        ),
        throwsA(isA<PlaceGalleryException>()),
      );
    });
  });

  group('fila offline e retry idempotente', () {
    test(
      'prepareQueue copia com nome gal_<hash> e deduplica por hash',
      () async {
        final a = await write('a.jpg', jpegBytes(7));
        final dup = await write('copia.jpg', jpegBytes(7));
        final b = await write('b.png', pngBytes(8));
        final photos = await PlaceGallery.prepareQueue(
          sourcePaths: [a.path, dup.path, b.path],
          queueDir: Directory('${tmp.path}/queue'),
        );
        expect(photos, hasLength(2));
        expect(photos.first.uploadName, startsWith('gal_'));
        expect(photos.first.uploadName, endsWith('.jpg'));
        expect(await File(photos.first.path).exists(), isTrue);

        final payload = PlaceGallery.outboxPayload(
          placeId: 'place1234567890',
          photos: photos,
        );
        expect(payload['place_id'], 'place1234567890');
        expect((payload['files'] as List), hasLength(2));
        // Destino da op é o próprio registro places (multipart gallery+).
        expect(
          OutboxStore.collectionFor(OutboxStore.entityPlaceGallery),
          'places',
        );
      },
    );

    test('pendingUploads pula foto já presente na galeria remota', () async {
      final a = await write('a.jpg', jpegBytes(11));
      final b = await write('b.jpg', jpegBytes(12));
      final photos = await PlaceGallery.prepareQueue(
        sourcePaths: [a.path, b.path],
        queueDir: Directory('${tmp.path}/queue'),
      );
      // PocketBase grava com sufixo aleatório preservando o prefixo.
      final remote = [
        photos.first.uploadName.replaceAll('.jpg', '_x9k2ab.jpg'),
      ];
      final pending = PlaceGallery.pendingUploads(
        queued: photos,
        remoteGalleryFileNames: remote,
      );
      expect(pending, hasLength(1));
      expect(pending.single.sha256Hex, photos.last.sha256Hex);
      // Retry após sucesso total: nada pendente, nada duplica.
      expect(
        PlaceGallery.pendingUploads(
          queued: photos,
          remoteGalleryFileNames: [
            ...remote,
            photos.last.uploadName.replaceAll('.jpg', '_zz11.jpg'),
          ],
        ),
        isEmpty,
      );
    });
  });

  group('rascunho persistente do formulário', () {
    test(
      'fechar/reabrir recupera fotos; clear mantém arquivos da fila',
      () async {
        final dir = Directory('${tmp.path}/draft');
        final store = PlaceGalleryDraftStore(dir);
        final src = await write('camera.jpg', jpegBytes(21));
        final added = await store.add(src.path);
        expect(added, hasLength(1));
        expect(added.single, isNot(src.path)); // cópia fora do cache do picker

        // Nova instância = formulário reaberto.
        final reopened = PlaceGalleryDraftStore(dir);
        expect(await reopened.load(), added);

        await reopened.clear();
        expect(await reopened.load(), isEmpty);
        expect(await File(added.single).exists(), isTrue);
      },
    );

    test('removeAt tira do manifesto e apaga a cópia do rascunho', () async {
      final store = PlaceGalleryDraftStore(Directory('${tmp.path}/draft'));
      final a = await write('a.jpg', jpegBytes(31));
      final b = await write('b.jpg', jpegBytes(32));
      await store.add(a.path);
      final both = await store.add(b.path);
      final after = await store.removeAt(0);
      expect(after, [both.last]);
      expect(await File(both.first).exists(), isFalse);
    });

    test('rascunho respeita o teto de 5 fotos', () async {
      final store = PlaceGalleryDraftStore(Directory('${tmp.path}/draft'));
      for (var i = 0; i < 5; i++) {
        await store.add((await write('p$i.jpg', jpegBytes(40 + i))).path);
      }
      final extra = await write('extra.jpg', jpegBytes(99));
      expect(
        () => store.add(extra.path),
        throwsA(isA<PlaceGalleryException>()),
      );
    });
  });
}

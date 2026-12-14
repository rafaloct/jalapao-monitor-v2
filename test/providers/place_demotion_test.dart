import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';

Place _place(String id, {String status = 'active', bool isSynced = true}) =>
    Place(
      id: id,
      name: 'Fervedouro $id',
      type: 'fervedouro',
      latitude: -10.4,
      longitude: -46.6,
      capacityTotal: 10,
      ownerName: 'Teste',
      contactPhone: '',
      status: status,
      isSynced: isSynced,
    );

void main() {
  group('PlaceProvider.demotedPlaces — local arquivado no servidor', () {
    test('ativo sincronizado que o servidor confirma inativo é arquivado', () {
      final out = PlaceProvider.demotedPlaces(
        [_place('dup_beija_flor_1'), _place('ok_beija_flor_02')],
        {'dup_beija_flor_1'},
      );
      expect(out.map((p) => p.id), ['dup_beija_flor_1']);
      expect(out.single.status, 'archived');
      // Fica só no tablet: não reenvia o status ao servidor.
      expect(out.single.isSynced, isTrue);
    });

    test('ausente da lista mas não confirmado inativo continua ativo', () {
      // Ex.: ponto comunitário restrito, escondido do cliente anônimo pela
      // listRule — ausência na lista não é arquivamento.
      expect(
        PlaceProvider.demotedPlaces([_place('restrito_00001')], {}),
        isEmpty,
      );
    });

    test('registro local ainda não sincronizado nunca é rebaixado', () {
      expect(
        PlaceProvider.demotedPlaces(
          [_place('novo_offline_01', isSynced: false)],
          {'novo_offline_01'},
        ),
        isEmpty,
      );
    });

    test('pendente/rejeitado local não é tocado', () {
      expect(
        PlaceProvider.demotedPlaces(
          [_place('pendente_00001', status: 'pending')],
          {'pendente_00001'},
        ),
        isEmpty,
      );
    });
  });
}

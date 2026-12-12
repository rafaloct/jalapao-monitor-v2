import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';

Place _place({String? paymentsMode, String? ticketPubkey}) => Place(
  id: 'plc_test_000001',
  name: 'Cachoeira do Formiga',
  type: 'cachoeira',
  latitude: -10.4,
  longitude: -46.6,
  capacityTotal: 25,
  ownerName: 'Teste',
  contactPhone: '',
  status: 'active',
  paymentsMode: paymentsMode,
  ticketPubkey: ticketPubkey,
);

void main() {
  group('PlaceProvider.remoteFieldsChanged — cobrança chega ao tablet', () {
    test('ligar payments_mode no servidor atualiza o place salvo', () {
      expect(
        PlaceProvider.remoteFieldsChanged(
          _place(),
          _place(paymentsMode: 'external'),
        ),
        isTrue,
      );
    });

    test('chave de ticket provisionada no servidor atualiza o place salvo', () {
      expect(
        PlaceProvider.remoteFieldsChanged(
          _place(paymentsMode: 'external'),
          _place(paymentsMode: 'external', ticketPubkey: 'pk'),
        ),
        isTrue,
      );
    });

    test('nada mudou: não regrava', () {
      expect(
        PlaceProvider.remoteFieldsChanged(
          _place(paymentsMode: 'external', ticketPubkey: 'pk'),
          _place(paymentsMode: 'external', ticketPubkey: 'pk'),
        ),
        isFalse,
      );
    });
  });

  group('Place.toJson — tablet não desliga a cobrança do servidor', () {
    test('modo desconhecido no tablet não é enviado', () {
      expect(_place().toJson().containsKey('payments_mode'), isFalse);
    });

    test('modo conhecido é enviado como está', () {
      expect(
        _place(paymentsMode: 'external').toJson()['payments_mode'],
        'external',
      );
    });
  });
}

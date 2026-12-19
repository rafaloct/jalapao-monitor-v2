import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/place.dart';

Place _place({int? bathCycleMinutes}) => Place(
  id: 'plc_bath_000001',
  name: 'Fervedouro Teste',
  type: 'fervedouro',
  latitude: -10.4,
  longitude: -46.6,
  capacityTotal: 10,
  ownerName: 'Teste',
  contactPhone: '',
  status: 'active',
  createdAt: DateTime.utc(2026, 12, 18, 12),
  bathCycleMinutes: bathCycleMinutes,
);

Map<String, dynamic> _json({Object? bathCycle, bool includeBath = true}) => {
  'id': 'plc_bath_000001',
  'name': 'Fervedouro Teste',
  'type': 'fervedouro',
  'latitude': -10.4,
  'longitude': -46.6,
  'capacity_total': 10,
  'owner_name': 'Teste',
  'contact_phone': '',
  'status': 'active',
  'photo_ids': <String>[],
  'description': '',
  'created_at_v2': '2026-12-18T12:00:00.000Z',
  if (includeBath) 'bath_cycle_minutes': bathCycle,
};

/// Adapter legado (pré-#372): grava só os HiveFields 0–17, como os tablets
/// em campo antes do campo 18 existir.
class _LegacyPlaceAdapter extends TypeAdapter<Place> {
  @override
  final int typeId = 1;

  @override
  Place read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Place(
      id: fields[0] as String,
      name: fields[1] as String,
      type: fields[2] as String,
      latitude: fields[3] as double,
      longitude: fields[4] as double,
      capacityTotal: fields[5] as int,
      ownerName: fields[6] as String,
      contactPhone: fields[7] as String,
      status: fields[8] as String,
      photoIds: (fields[9] as List).cast<String>(),
      description: fields[10] as String,
      isSynced: fields[11] as bool,
      createdAt: fields[12] as DateTime?,
      approvedAt: fields[13] as DateTime?,
      approvedBy: fields[14] as String?,
      operatingHours: fields[15] as String?,
      paymentsMode: fields[16] as String?,
      ticketPubkey: fields[17] as String?,
    );
  }

  @override
  void write(BinaryWriter writer, Place obj) {
    writer
      ..writeByte(18)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.name)
      ..writeByte(2)
      ..write(obj.type)
      ..writeByte(3)
      ..write(obj.latitude)
      ..writeByte(4)
      ..write(obj.longitude)
      ..writeByte(5)
      ..write(obj.capacityTotal)
      ..writeByte(6)
      ..write(obj.ownerName)
      ..writeByte(7)
      ..write(obj.contactPhone)
      ..writeByte(8)
      ..write(obj.status)
      ..writeByte(9)
      ..write(obj.photoIds)
      ..writeByte(10)
      ..write(obj.description)
      ..writeByte(11)
      ..write(obj.isSynced)
      ..writeByte(12)
      ..write(obj.createdAt)
      ..writeByte(13)
      ..write(obj.approvedAt)
      ..writeByte(14)
      ..write(obj.approvedBy)
      ..writeByte(15)
      ..write(obj.operatingHours)
      ..writeByte(16)
      ..write(obj.paymentsMode)
      ..writeByte(17)
      ..write(obj.ticketPubkey);
  }
}

void main() {
  group('#372 — Place.bathCycleMinutes (ADR 0004)', () {
    test('padrão é null e resolve para o fallback 20', () {
      final place = _place();
      expect(place.bathCycleMinutes, isNull);
      expect(place.resolvedBathCycleMinutes, 20);
      expect(Place.resolveBathCycleMinutes(null), 20);
    });

    test('resolução clampa na faixa configurada 10–120', () {
      // 0 = number vazio do PocketBase (#370): não configurado, fallback.
      expect(Place.resolveBathCycleMinutes(0), 20);
      expect(Place.resolveBathCycleMinutes(-5), 20);
      expect(Place.resolveBathCycleMinutes(5), 10);
      expect(Place.resolveBathCycleMinutes(10), 10);
      expect(Place.resolveBathCycleMinutes(45), 45);
      expect(Place.resolveBathCycleMinutes(120), 120);
      expect(Place.resolveBathCycleMinutes(200), 120);
    });

    test('toJson nunca carrega o ciclo: payload completo não o mistura', () {
      // #370: gerente só pode PATCH parcial somente com o ciclo; payload
      // completo com o campo retorna 404. Nem null (não apaga o servidor)
      // nem valor configurado viajam no sync completo do place.
      expect(_place().toJson().containsKey('bath_cycle_minutes'), isFalse);
      expect(
        _place(bathCycleMinutes: 15).toJson().containsKey('bath_cycle_minutes'),
        isFalse,
      );
      expect(
        _place(bathCycleMinutes: 0).toJson().containsKey('bath_cycle_minutes'),
        isFalse,
      );
    });

    test('bathCyclePatchJson é somente o ciclo, clampado na faixa', () {
      expect(_place(bathCycleMinutes: 15).bathCyclePatchJson(), {
        'bath_cycle_minutes': 15,
      });
      expect(_place(bathCycleMinutes: 5).bathCyclePatchJson(), {
        'bath_cycle_minutes': 10,
      });
      expect(_place(bathCycleMinutes: 200).bathCyclePatchJson(), {
        'bath_cycle_minutes': 120,
      });
    });

    test('bathCyclePatchJson vazio sem configuração: 0 nunca é enviado', () {
      expect(_place().bathCyclePatchJson(), isEmpty);
      expect(_place(bathCycleMinutes: 0).bathCyclePatchJson(), isEmpty);
    });

    test('buffer de fotos não entra no payload do place (fica local)', () {
      final json = _place(bathCycleMinutes: 15).toJson();
      expect(json.keys.where((k) => k.contains('photo_buffer')), isEmpty);
      expect(json.keys.where((k) => k.contains('buffer')), isEmpty);
    });

    test('fromJson: ausente/null/0/vazio é não configurado (null)', () {
      expect(
        Place.fromJson(_json(includeBath: false)).bathCycleMinutes,
        isNull,
      );
      expect(Place.fromJson(_json(bathCycle: null)).bathCycleMinutes, isNull);
      // PocketBase devolve 0 para number não preenchido: não vira 10.
      expect(Place.fromJson(_json(bathCycle: 0)).bathCycleMinutes, isNull);
      expect(Place.fromJson(_json(bathCycle: '')).bathCycleMinutes, isNull);
    });

    test('fromJson: valor presente é lido e validado na faixa 10–120', () {
      expect(Place.fromJson(_json(bathCycle: 15)).bathCycleMinutes, 15);
      expect(Place.fromJson(_json(bathCycle: 30.0)).bathCycleMinutes, 30);
      expect(Place.fromJson(_json(bathCycle: '25')).bathCycleMinutes, 25);
      expect(Place.fromJson(_json(bathCycle: 5)).bathCycleMinutes, 10);
      expect(Place.fromJson(_json(bathCycle: 200)).bathCycleMinutes, 120);
    });

    test('round-trip patch + fromJson preserva o ciclo', () {
      final place = _place(bathCycleMinutes: 35);
      final restored = Place.fromJson({
        ...place.toJson(),
        ...place.bathCyclePatchJson(),
        'created_at_v2': '2026-12-18T12:00:00.000Z',
      });
      expect(restored.bathCycleMinutes, 35);
    });

    test('copyWith preserva e atualiza o ciclo', () {
      final place = _place(bathCycleMinutes: 15);
      expect(place.copyWith(status: 'active').bathCycleMinutes, 15);
      expect(place.copyWith(bathCycleMinutes: 40).bathCycleMinutes, 40);
      expect(place.bathCycleMinutes, 15);
    });
  });

  group('#372 — Hive offline e compatibilidade com registro antigo', () {
    late Directory tempDir;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('place_bath_hive');
      Hive.init(tempDir.path);
    });

    tearDown(() async {
      await Hive.close();
      if (await tempDir.exists()) await tempDir.delete(recursive: true);
    });

    test('round-trip Hive com valor e com null', () async {
      Hive.registerAdapter(PlaceAdapter(), override: true);
      var box = await Hive.openBox<Place>('places_bath');
      await box.put('com', _place(bathCycleMinutes: 15));
      await box.put('sem', _place());
      await box.close();

      box = await Hive.openBox<Place>('places_bath');
      expect(box.get('com')!.bathCycleMinutes, 15);
      expect(box.get('com')!.resolvedBathCycleMinutes, 15);
      expect(box.get('sem')!.bathCycleMinutes, isNull);
      expect(box.get('sem')!.resolvedBathCycleMinutes, 20);
    });

    test('registro antigo (18 campos, sem o 18) lê null sem quebrar', () async {
      // Grava como o app antigo gravava em campo.
      Hive.registerAdapter(_LegacyPlaceAdapter(), override: true);
      var box = await Hive.openBox<Place>('places_legado');
      await box.put('antigo', _place(bathCycleMinutes: 15));
      await box.close();

      // App novo lê o mesmo arquivo: campo 18 ausente → null → fallback 20.
      Hive.registerAdapter(PlaceAdapter(), override: true);
      box = await Hive.openBox<Place>('places_legado');
      final restored = box.get('antigo')!;
      expect(restored.name, 'Fervedouro Teste');
      expect(restored.bathCycleMinutes, isNull);
      expect(restored.resolvedBathCycleMinutes, 20);

      // E regrava já com o campo 18 sem perder o registro.
      await box.put('antigo', restored.copyWith(bathCycleMinutes: 30));
      await box.close();
      box = await Hive.openBox<Place>('places_legado');
      expect(box.get('antigo')!.bathCycleMinutes, 30);
    });

    test('registro novo (19 campos) é legível pelo adapter antigo', () async {
      Hive.registerAdapter(PlaceAdapter(), override: true);
      var box = await Hive.openBox<Place>('places_novo');
      await box.put('novo', _place(bathCycleMinutes: 15));
      await box.close();

      // Tablet ainda sem a atualização ignora o campo 18 desconhecido.
      Hive.registerAdapter(_LegacyPlaceAdapter(), override: true);
      box = await Hive.openBox<Place>('places_novo');
      expect(box.get('novo')!.name, 'Fervedouro Teste');
      expect(box.get('novo')!.bathCycleMinutes, isNull);
    });
  });
}

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/normative_capacity.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/theme/place_type_style.dart';

void main() {
  Place buildPlace({
    String id = 'plc_test_000001',
    required String name,
    String type = 'cachoeira',
    int capacityTotal = 100,
  }) {
    return Place(
      id: id,
      name: name,
      type: type,
      latitude: -10.4,
      longitude: -46.6,
      capacityTotal: capacityTotal,
      ownerName: 'Teste',
      contactPhone: '',
      status: 'active',
    );
  }

  group('NormativeCapacityCatalog — AUD-2', () {
    test('normaliza slugs removendo acentos, espaços e pontuação', () {
      expect(
        NormativeCapacityCatalog.normalizePlaceSlug('Fervedouro da Ceiça'),
        'fervedouro-da-ceica',
      );
      expect(
        NormativeCapacityCatalog.normalizePlaceSlug('Dunas do Jalapão'),
        'dunas-do-jalapao',
      );
      expect(
        NormativeCapacityCatalog.normalizePlaceSlug('Serra do Espírito Santo'),
        'serra-do-espirito-santo',
      );
      expect(
        NormativeCapacityCatalog.normalizePlaceSlug('Cachoeira do Formiga'),
        'cachoeira-do-formiga',
      );
    });

    test('unifica Cachoeira da/do Formiga em 25 banhistas (elimina divergência 25 vs 100)', () {
      final formigaDa = buildPlace(
        name: 'Cachoeira da Formiga',
        capacityTotal: 100,
      );
      final formigaDo = buildPlace(
        name: 'Cachoeira do Formiga',
        capacityTotal: 25,
      );

      final resolvedDa = NormativeCapacityCatalog.resolveForPlace(formigaDa);
      final resolvedDo = NormativeCapacityCatalog.resolveForPlace(formigaDo);

      expect(resolvedDa.instantaneousLimit, 25);
      expect(resolvedDo.instantaneousLimit, 25);
      expect(resolvedDa.capacityStatus, 'estimativa_operacional');
      expect(resolvedDa.maxPaxPerGuide, 10);
      expect(resolvedDa.isFromNormativeTable, isTrue);
    });

    test('aplica IN Naturatins 02/2024 vigente para Dunas (600/dia) e Serra (250/dia)', () {
      final dunas = buildPlace(
        name: 'Dunas do Jalapão',
        type: 'atrativo_cultural',
        capacityTotal: 0,
      );
      final serra = buildPlace(
        name: 'Serra do Espírito Santo',
        type: 'atrativo_cultural',
        capacityTotal: 0,
      );

      final resDunas = NormativeCapacityCatalog.resolveForPlace(dunas);
      expect(resDunas.dailyQuota, 600);
      expect(resDunas.dailyQuota, isNot(200));
      expect(resDunas.capacityStatus, 'normativa_vigente');
      expect(resDunas.version, 3);
      expect(resDunas.shifts.length, 2);
      expect(resDunas.shifts[0].shift, 'manha');
      expect(resDunas.shifts[0].quota, 200);
      expect(resDunas.shifts[1].shift, 'tarde');
      expect(resDunas.shifts[1].quota, 400);
      expect(resDunas.maxPaxPerGuide, 12);

      final resSerra = NormativeCapacityCatalog.resolveForPlace(serra);
      expect(resSerra.dailyQuota, 250);
      expect(resSerra.dailyQuota, isNot(100));
      expect(resSerra.capacityStatus, 'normativa_vigente');
      expect(resSerra.version, 3);
      expect(resSerra.maxPaxPerGuide, 12);
    });

    test('ignora registros revogados mesmo com versão mais alta', () {
      final place = buildPlace(
        name: 'Dunas do Jalapão',
        type: 'atrativo_cultural',
        capacityTotal: 0,
      );
      final revokedRemote = NormativeCapacity(
        placeSlug: 'dunas-do-jalapao',
        placeName: 'Dunas do Jalapao',
        placeType: 'atrativo_cultural',
        capacityDaily: 999,
        sourceNorm: 'Revogada',
        capacityStatus: 'revogada',
        version: 99,
        effectiveFrom: DateTime.utc(2026, 1, 1),
        isActive: true,
      );

      final resolved = NormativeCapacityCatalog.resolveForPlace(
        place,
        remoteEntries: [revokedRemote],
      );
      expect(resolved.dailyQuota, 600);
      expect(resolved.version, 3);
    });

    test('precedência remota: place_id > place_slug > tabela embarcada > place.capacityTotal', () {
      final place = buildPlace(
        id: 'plc_formiga_01',
        name: 'Cachoeira da Formiga',
        capacityTotal: 100,
      );
      final bySlug = NormativeCapacity(
        placeSlug: 'cachoeira-da-formiga',
        placeName: 'Cachoeira da Formiga',
        placeType: 'cachoeira',
        capacityInstantaneous: 22,
        capacityDaily: 180,
        sourceNorm: 'Licença Ambiental Naturatins n. 001/2027',
        capacityStatus: 'licenca_ambiental',
        version: 2,
        effectiveFrom: DateTime.utc(2027, 1, 10),
        isActive: true,
      );
      final byPlaceId = NormativeCapacity(
        placeId: 'plc_formiga_01',
        placeSlug: 'outro-slug',
        placeName: 'Cachoeira da Formiga',
        placeType: 'cachoeira',
        capacityInstantaneous: 18,
        capacityDaily: 150,
        sourceNorm: 'Licença Ambiental Naturatins n. 002/2027',
        capacityStatus: 'licenca_ambiental',
        version: 3,
        effectiveFrom: DateTime.utc(2027, 2, 1),
        isActive: true,
      );

      final resSlug = NormativeCapacityCatalog.resolveForPlace(
        place,
        remoteEntries: [bySlug],
      );
      expect(resSlug.instantaneousLimit, 22);
      expect(resSlug.dailyQuota, 180);
      expect(resSlug.capacityStatus, 'licenca_ambiental');
      expect(resSlug.statusLabel, 'Licença ambiental');

      final resId = NormativeCapacityCatalog.resolveForPlace(
        place,
        remoteEntries: [bySlug, byPlaceId],
      );
      expect(resId.instantaneousLimit, 18);
      expect(resId.dailyQuota, 150);
      expect(resId.version, 3);

      final customPlace = buildPlace(
        name: 'Barreira TTS Entrada Norte',
        type: 'barreira_controle',
        capacityTotal: 50,
      );
      final resFallback = NormativeCapacityCatalog.resolveForPlace(customPlace);
      expect(resFallback.instantaneousLimit, 50);
      expect(resFallback.dailyQuota, isNull);
      expect(resFallback.isFromNormativeTable, isFalse);
      expect(resFallback.statusLabel, 'Cadastro local');
    });

    test('roundtrip JSON de NormativeCapacity preserva turnos e datas', () {
      final dunas = NormativeCapacityCatalog.defaultEntries.firstWhere(
        (e) => e.placeSlug == 'dunas-do-jalapao' && e.isActive,
      );
      final restored = NormativeCapacity.fromJson(dunas.toJson());
      expect(restored.placeSlug, dunas.placeSlug);
      expect(restored.capacityDaily, 600);
      expect(restored.capacityInstantaneous, isNull);
      expect(restored.capacityShifts.length, 2);
      expect(restored.capacityShifts[1].quota, 400);
      expect(restored.isActive, isTrue);
      expect(restored.version, 3);
    });

    test('paridade 1:1 com data/capacity/normative_capacities_v1.json', () {
      final file = File('data/capacity/normative_capacities_v1.json');
      expect(file.existsSync(), isTrue);

      final decoded =
          jsonDecode(file.readAsStringSync()) as Map<String, dynamic>;
      expect(decoded['table_version'], NormativeCapacityCatalog.tableVersion);

      final jsonRecords = (decoded['records'] as List)
          .cast<Map<String, dynamic>>()
          .map(NormativeCapacity.fromJson)
          .toList();

      expect(
        NormativeCapacityCatalog.defaultEntries.length,
        jsonRecords.length,
      );
      for (var i = 0; i < jsonRecords.length; i++) {
        final a = NormativeCapacityCatalog.defaultEntries[i];
        final b = jsonRecords[i];
        expect(a.placeSlug, b.placeSlug);
        expect(a.version, b.version);
        expect(a.placeType, b.placeType);
        expect(a.capacityInstantaneous, b.capacityInstantaneous);
        expect(a.capacityDaily, b.capacityDaily);
        expect(a.capacityStatus, b.capacityStatus);
        expect(a.isActive, b.isActive);
        expect(a.maxPaxPerGuide, b.maxPaxPerGuide);
      }
    });

    test('PlaceTypeStyle cobre praia_fluvial e barreira_controle', () {
      expect(PlaceTypeStyle.label('praia_fluvial'), 'Praia Fluvial');
      expect(PlaceTypeStyle.pluralLabel('praia_fluvial'), 'Praias Fluviais');
      expect(PlaceTypeStyle.unitLabel('praia_fluvial'), 'banhistas');

      expect(PlaceTypeStyle.label('barreira_controle'), 'Barreira de Controle');
      expect(
        PlaceTypeStyle.pluralLabel('barreira_controle'),
        'Barreiras de Controle',
      );
      expect(PlaceTypeStyle.unitLabel('barreira_controle'), 'passagens');
    });
  });
}

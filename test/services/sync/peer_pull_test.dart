import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/services/sync/peer_merge.dart';
import 'package:jalapao_monitor/services/sync/peer_pull.dart';

/// MULTI-01 (decisão 2026-12-11): dois tablets no mesmo fervedouro/atrativo
/// precisam ver a mesma fila, água e lotação.
void main() {
  final t0 = DateTime.utc(2026, 12, 11, 15);

  Visit local(String status, {bool synced = true, int pax = 4}) => Visit(
    id: 'g1',
    paxQty: pax,
    status: status,
    arrivalTime: t0,
    isSynced: synced,
  );

  Map<String, dynamic> row(String status, {int pax = 4, String? exit}) => {
    'id': 'g1',
    'pax_qty': pax,
    'status': status,
    'arrival_time': '2026-12-11 15:00:00.000Z',
    'entry_time': '',
    'exit_time': exit ?? '',
    'atrativo': 'Fervedouro dos Buritis',
    'tablet_id': 'TAB-02',
    'group_id': '',
    'capacity_limit': 10,
    'group_name': 'G-2001',
    'origin_city': '',
  };

  group('decideVisit', () {
    test('grupo novo de outro tablet entra', () {
      expect(
        decideVisit(null, visitFromRemote(row('fila'))),
        PeerAction.insert,
      );
    });

    test('status avança, nunca regride', () {
      expect(
        decideVisit(local('fila'), visitFromRemote(row('agua'))),
        PeerAction.replace,
      );
      expect(
        decideVisit(local('concluido'), visitFromRemote(row('agua'))),
        PeerAction.keep,
      );
    });

    test('alteração local não enviada vence remoto do mesmo estágio', () {
      expect(
        decideVisit(
          local('fila', synced: false, pax: 2),
          visitFromRemote(row('fila', pax: 4)),
        ),
        PeerAction.keep,
      );
      expect(
        decideVisit(local('fila', pax: 2), visitFromRemote(row('fila'))),
        PeerAction.replace,
      );
    });

    test('mesmo instante em fusos diferentes não conta como mudança', () {
      final l = local('agua')..entryTime = t0.toLocal();
      final r = visitFromRemote(
        row('agua')..['entry_time'] = '2026-12-11 15:00:00.000Z',
      );
      expect(decideVisit(l, r), PeerAction.keep);
    });

    test('removido no outro tablet apaga aqui; desconhecido é ignorado', () {
      expect(
        decideVisit(local('fila'), visitFromRemote(row('removido'))),
        PeerAction.delete,
      );
      expect(
        decideVisit(null, visitFromRemote(row('removido'))),
        PeerAction.keep,
      );
    });
  });

  test('decidePlaceVisit: saída do colega fecha o grupo aqui', () {
    final l = PlaceVisit(
      id: 'p1',
      placeId: 'x',
      paxQty: 3,
      arrivalTime: t0,
      status: 'visiting',
      isSynced: true,
    );
    final r = l.copyWith(status: 'exited', exitTime: t0);
    expect(decidePlaceVisit(l, r), PeerAction.replace);
    expect(decidePlaceVisit(r, l), PeerAction.keep);
  });

  test('saída desfeita (marcada) regride nos colegas; cópia velha não', () {
    final exited = PlaceVisit(
      id: 'p1',
      placeId: 'x',
      paxQty: 3,
      arrivalTime: t0,
      exitTime: t0,
      status: 'exited',
      isSynced: true,
    );
    final stale = exited.copyWith(status: 'visiting')..exitTime = null;
    final corrected = stale.copyWith(notes: '$correctionMark saída desfeita');
    expect(decidePlaceVisit(exited, stale), PeerAction.keep);
    expect(decidePlaceVisit(exited, corrected), PeerAction.replace);
    // A mesma correção já aplicada não reabre uma saída nova posterior.
    final exitedAgain = corrected.copyWith(status: 'exited', exitTime: t0);
    expect(decidePlaceVisit(exitedAgain, corrected), PeerAction.keep);
    // Cancelado aqui depois da correção: a correção velha não ressuscita.
    final cancelledAfter = corrected.copyWith(
      status: 'cancelled',
      notes: '${corrected.notes} | [CANCELADO] duplicado',
    );
    expect(decidePlaceVisit(cancelledAfter, corrected), PeerAction.keep);
    // Saída local ainda não enviada nunca é desfeita pelo colega.
    expect(
      decidePlaceVisit(exited.copyWith(isSynced: false), corrected),
      PeerAction.keep,
    );
  });

  group('PeerPuller', () {
    late Directory dir;
    late Box<Visit> box;

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('peer_pull');
      Hive.init(dir.path);
      if (!Hive.isAdapterRegistered(0)) Hive.registerAdapter(VisitAdapter());
      box = await Hive.openBox<Visit>('visits_peer');
    });

    tearDown(() async {
      await Hive.close();
      await dir.delete(recursive: true);
    });

    test('funde grupos do colega e respeita filtro por local', () async {
      String? gotFilter;
      Map<String, dynamic>? gotParams;
      final puller = PeerPuller(
        visitsBox: box,
        fetch: (c, f, p) async {
          gotFilter = f;
          gotParams = p;
          return [row('agua'), row('fila')..['id'] = 'g2'];
        },
      );
      await box.put('g1', local('fila'));

      final r = await puller.pullVisits('Fervedouro dos Buritis', now: t0);

      expect(r.inserted, 1);
      expect(r.replaced, 1);
      expect(box.get('g1')!.status, 'agua');
      expect(box.get('g2')!.isSynced, isTrue, reason: 'não reenviar');
      expect(gotFilter, contains('atrativo = {:a}'));
      expect(gotParams!['a'], 'Fervedouro dos Buritis');
      // 2 dias antes da meia-noite BRT de 11/12 = 09/12 03:00 UTC
      expect(gotParams!['since'], '2026-12-09 03:00:00.000Z');
    });

    test('sem local configurado não consulta o servidor', () async {
      var called = false;
      final puller = PeerPuller(
        visitsBox: box,
        fetch: (c, f, p) async {
          called = true;
          return [];
        },
      );
      expect((await puller.pullVisits('  ')).changed, isFalse);
      expect(called, isFalse);
    });
  });

  group('reservas de outro tablet (sync-down)', () {
    late Directory dir;
    late Box<Reservation> box;

    Map<String, dynamic> resRow(
      String id, {
      String status = 'reserva',
      String tablet = 'TAB-A',
      int pax = 2,
    }) => {
      'id': id,
      'place_id': 'pousada1',
      'pax_qty': pax,
      'guest_name': 'Grupo $id',
      'contact_phone': '',
      'scheduled_time': '2026-12-18 18:00:00.000Z',
      'arrival_time': status == 'reserva' ? '' : '2026-12-18 18:05:00.000Z',
      'exit_time': '',
      'status': status,
      'notes': '',
      'tablet_id': tablet,
      'is_estimated': false,
      'origin_city': '',
      'origins': [],
      'table_label': 'Mesa 4',
      'channel': 'online',
      'daily_rate_cents': 25000,
      'nights': 2,
      'payment_ref_diaria': '',
      'payment_method_diaria': '',
      'diaria_paid_at': '',
    };

    Reservation localRes(
      String id, {
      String status = 'reserva',
      bool synced = true,
      int pax = 2,
    }) => Reservation(
      id: id,
      placeId: 'pousada1',
      paxQty: pax,
      guestName: 'Grupo $id',
      scheduledTime: DateTime.utc(2026, 12, 18, 18),
      status: status,
      tabletId: 'TAB-B',
      isSynced: synced,
    );

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('peer_pull_res');
      Hive.init(dir.path);
      if (!Hive.isAdapterRegistered(3)) {
        Hive.registerAdapter(ReservationAdapter());
      }
      box = await Hive.openBox<Reservation>('reservations_peer');
    });

    tearDown(() async {
      await Hive.close();
      await dir.delete(recursive: true);
    });

    test('servidor tem 3, B só a própria → pull traz as do colega', () async {
      String? gotCollection;
      String? gotFilter;
      Map<String, dynamic>? gotParams;
      final puller = PeerPuller(
        reservationsBox: box,
        fetch: (c, f, p) async {
          gotCollection = c;
          gotFilter = f;
          gotParams = p;
          // As 3 do servidor: 1 própria do B + 2 criadas no tablet A.
          return [
            resRow('rB', tablet: 'TAB-B'),
            resRow('rA1'),
            resRow('rA2', status: 'no_local'),
          ];
        },
      );
      await box.put('rB', localRes('rB'));

      final r = await puller.pullReservations('pousada1', now: t0);

      expect(gotCollection, 'reservations');
      expect(gotFilter, contains('place_id = {:p}'));
      expect(gotParams!['p'], 'pousada1');
      expect(r.inserted, 2);
      expect(box.length, 3);
      expect(box.get('rA2')!.status, 'no_local');
      expect(box.get('rA1')!.isSynced, isTrue, reason: 'não reenviar');
      expect(box.get('rA1')!.tableLabel, 'Mesa 4');
      expect(box.get('rA1')!.dailyRateCents, 25000);
      expect(box.get('rA1')!.nights, 2);
      expect(box.get('rA1')!.contactPhone, isNull);
    });

    test('check-in/cancelamento do colega avança; nunca regride', () async {
      await box.put('r1', localRes('r1'));
      await box.put('r2', localRes('r2', status: 'concluida'));
      final puller = PeerPuller(
        reservationsBox: box,
        fetch: (c, f, p) async => [
          resRow('r1', status: 'no_local'),
          resRow('r2', status: 'no_local'),
        ],
      );

      final r = await puller.pullReservations('pousada1', now: t0);

      expect(r.replaced, 1);
      expect(box.get('r1')!.status, 'no_local');
      expect(box.get('r2')!.status, 'concluida');
    });

    test('alteração local não enviada vence remoto do mesmo estágio', () async {
      await box.put('r1', localRes('r1', synced: false, pax: 5));
      final puller = PeerPuller(
        reservationsBox: box,
        fetch: (c, f, p) async => [resRow('r1', pax: 2)],
      );

      final r = await puller.pullReservations('pousada1', now: t0);

      expect(r.changed, isFalse);
      expect(box.get('r1')!.paxQty, 5);
      expect(box.get('r1')!.isSynced, isFalse);
    });

    test('decideReservation: cancelada do colega substitui reserva', () async {
      expect(
        decideReservation(
          localRes('r1'),
          reservationFromRemote(resRow('r1', status: 'cancelada')),
        ),
        PeerAction.replace,
      );
      expect(
        decideReservation(
          localRes('r1', status: 'cancelada'),
          reservationFromRemote(resRow('r1')),
        ),
        PeerAction.keep,
      );
      // Terminais divergentes não se sobrescrevem.
      expect(
        decideReservation(
          localRes('r1', status: 'concluida'),
          reservationFromRemote(resRow('r1', status: 'cancelada')),
        ),
        PeerAction.keep,
      );
      // Check-out desfeito (marcado) regride nos colegas; cópia velha não.
      final corrected = reservationFromRemote(
        resRow('r1', status: 'no_local')
          ..['notes'] = '$correctionMark check-out desfeito 18/12 15:00',
      );
      expect(
        decideReservation(localRes('r1', status: 'concluida'), corrected),
        PeerAction.replace,
      );
    });
  });
}

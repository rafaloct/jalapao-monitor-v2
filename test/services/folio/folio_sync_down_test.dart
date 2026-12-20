import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/services/folio/folio_commands.dart';
import 'package:jalapao_monitor/services/folio/folio_record_id.dart';
import 'package:jalapao_monitor/services/folio/folio_sync_down.dart';
import 'package:jalapao_monitor/services/sync_service.dart';
import 'package:jalapao_monitor/services/sync_sink.dart';

// Dados 100% sintéticos. Dois tablets simulados (projeção + outbox
// próprias) contra um PocketBase falso que reproduz o que importa do
// servidor real: upsert por id, índice único de folio aberto por
// estadia/agência e campos opcionais vazios como ""/0 na leitura.
const placeId = 'plc_synth_pou01';
const stay = FolioStaySnapshot(
  reservationRef: 'res_synth07',
  placeId: placeId,
  status: 'no_local',
  tableLabel: 'Q-03',
);
const operador = FolioActor(id: 'op_synth', role: 'operador', placeId: placeId);
const gerente = FolioActor(id: 'ger_synth', role: 'gerente', placeId: placeId);
const coordenador = FolioActor(
  id: 'coord_synth',
  role: 'coordenador',
  placeId: placeId,
);

class FakePocketBase {
  final folios = <String, Map<String, dynamic>>{};
  final charges = <String, Map<String, dynamic>>{};
  final fetches = <({String collection, String filter, Map params})>[];
  var _tick = 0;

  String _now() => DateTime.utc(
    2026,
    12,
    8,
    20,
  ).add(Duration(minutes: ++_tick)).toIso8601String();

  Map<String, Map<String, dynamic>> _table(String collection) =>
      collection == 'guest_folio' ? folios : charges;

  /// Upsert do sink da outbox; folio aberto duplicado viola o índice
  /// único parcial da migration, como no PocketBase real.
  void apply(SyncMutation mutation) {
    final table = _table(mutation.entityType);
    final payload = Map<String, dynamic>.from(mutation.payload);
    if (mutation.entityType == 'guest_folio' && payload['state'] == 'open') {
      for (final other in folios.values) {
        if (other['id'] == mutation.entityId || other['state'] != 'open') {
          continue;
        }
        final sameStay =
            (payload['reservation_ref'] as String?)?.isNotEmpty == true &&
            other['reservation_ref'] == payload['reservation_ref'];
        final sameAgency =
            (payload['agency_ref'] as String?)?.isNotEmpty == true &&
            other['agency_ref'] == payload['agency_ref'] &&
            other['period'] == payload['period'];
        if (sameStay || sameAgency) {
          throw StateError('unique index: folio já aberto');
        }
      }
    }
    final existing = table[mutation.entityId];
    payload['created'] = existing?['created'] ?? _now();
    payload['updated'] = _now();
    table[mutation.entityId] = payload;
  }

  Future<List<Map<String, dynamic>>> fetch(
    String collection,
    String filter,
    Map<String, dynamic> params,
  ) async {
    fetches.add((collection: collection, filter: filter, params: params));
    final since = params['since'] as String?;
    bool recent(Map<String, dynamic> row) =>
        since == null ||
        (row['updated'] as String).compareTo(since.replaceFirst(' ', 'T')) >= 0;
    final rows = _table(collection).values.where((row) {
      if (row['place_id'] != params['p']) return false;
      if (params.containsKey('r')) return row['folio_ref'] == params['r'];
      if (collection == 'guest_folio') {
        return row['state'] == 'open' || recent(row);
      }
      final refs = {
        for (final e in params.entries)
          if (e.key.startsWith('f')) e.value,
      };
      return refs.contains(row['folio_ref']) || recent(row);
    });
    return [for (final row in rows) _pbStyle(collection, row)];
  }

  /// PocketBase devolve opcional vazio como ""/0/null, não omitido.
  Map<String, dynamic> _pbStyle(String collection, Map<String, dynamic> row) {
    final out = Map<String, dynamic>.from(row);
    if (collection == 'guest_folio') {
      for (final key in const [
        'reservation_ref',
        'agency_ref',
        'period',
        'room_label',
        'account_token_verifier',
        'account_token_issued_at',
        'account_token_expires_at',
        'settled_at',
        'closed_at',
      ]) {
        out.putIfAbsent(key, () => '');
      }
      out.putIfAbsent('credit_limit_cents', () => 0);
    } else {
      for (final key in const [
        'subfolio_ref',
        'order_ref',
        'voided_at',
        'void_reason',
        'voided_by',
      ]) {
        out.putIfAbsent(key, () => '');
      }
    }
    return out;
  }
}

class Tablet {
  Tablet(this.name, this.server) {
    commands = FolioCommands(
      store: store,
      recordMutations: (mutations) async => mutations.forEach(_enqueue),
      clock: () => DateTime.utc(2026, 12, 8, 20),
      refGenerator: (prefix) =>
          '$prefix$name${(++_refSeq).toString().padLeft(3, '0')}',
    );
    syncDown = FolioSyncDown(
      fetch: server.fetch,
      folios: store.folios,
      charges: store.charges,
      saveFolio: store.saveFolio,
      saveCharge: store.saveCharge,
      pendingEntityIds: () async => {
        for (final m in queue)
          (m.payload[m.entityType == 'guest_folio' ? 'folio_ref' : 'charge_ref']
              as String),
      },
      discardPending: (entityType, entityId) async => queue.removeWhere(
        (m) =>
            m.entityType == entityType && m.entityId == folioRecordId(entityId),
      ),
      recordMutations: (mutations) async {
        for (final m in mutations) {
          _enqueue(SyncMutation.upsert(m.entityType, m.entityId, m.payload));
        }
      },
      clock: () => DateTime.utc(2026, 12, 8, 21),
    );
  }

  final String name;
  final FakePocketBase server;
  final store = InMemoryFolioStore();
  final queue = <SyncMutation>[];
  late final FolioCommands commands;
  late final FolioSyncDown syncDown;
  var _refSeq = 0;

  void _enqueue(SyncMutation raw) {
    // Borda da outbox (SyncService): ref fol_*/chg_* vira id PocketBase.
    final refKey = raw.entityType == 'guest_folio' ? 'folio_ref' : 'charge_ref';
    final recordId = folioRecordId(raw.payload[refKey] as String);
    final mutation = SyncMutation.upsert(raw.entityType, recordId, {
      ...raw.payload,
      'id': recordId,
    });
    // Outbox real: upsert-latest-wins por entidade pendente.
    queue.removeWhere(
      (m) =>
          m.entityType == mutation.entityType &&
          m.entityId == mutation.entityId,
    );
    queue.add(mutation);
  }

  /// Drena a outbox; op que o servidor rejeita continua pendente.
  void drain() {
    for (final mutation in List.of(queue)) {
      try {
        server.apply(mutation);
        queue.remove(mutation);
      } catch (_) {
        // markFailed: retry no próximo ciclo, como no SyncService.
      }
    }
  }

  Future<FolioSyncDownResult> pull() => syncDown.pull(placeId);

  Future<FolioCharge> post(
    String folioRef, {
    int unit = 1200,
    int qty = 2,
    String? idempotencyKey,
  }) => commands.postCharge(
    folioRef: folioRef,
    actor: operador,
    sessionId: 'ses_$name',
    kind: ChargeKind.product,
    label: 'Item sintético',
    qty: qty,
    unitAmountCents: unit,
    stay: stay,
    idempotencyKey: idempotencyKey,
  );
}

void main() {
  late FakePocketBase server;
  late Tablet a;
  late Tablet b;

  setUp(() {
    server = FakePocketBase();
    a = Tablet('a', server);
    b = Tablet('b', server);
  });

  Future<GuestFolio> openOnA() async {
    final folio = (await a.commands.openOnCheckIn(
      stay: stay,
      sessionId: 'ses_a',
      actor: operador,
      subfolios: const ['H-1'],
    )).folio;
    return folio;
  }

  test('tablet B baixa folio aberto e charges de A sem reiniciar', () async {
    final folio = await openOnA();
    await a.post(folio.folioRef);
    a.drain();

    final result = await b.pull();

    expect(result.foliosInserted, 1);
    expect(result.chargesInserted, 1);
    expect(b.commands.folioByRef(folio.folioRef)?.state, FolioState.open);
    expect(b.commands.balanceCents(folio.folioRef), 2400);
    // Sem teto no servidor (0/vazio) não vira credit_limit 0 no tablet.
    expect(b.commands.folioByRef(folio.folioRef)?.creditLimitCents, isNull);
    expect(
      b.commands.eligibleFolios(
        placeId: placeId,
        staysByRef: {stay.reservationRef: stay},
      ),
      hasLength(1),
    );
    // Escopo SEC-3: toda consulta filtra o place ativo.
    expect(server.fetches, isNotEmpty);
    for (final fetch in server.fetches) {
      expect(fetch.filter, contains('place_id = {:p}'));
      expect(fetch.params['p'], placeId);
    }

    // B lança no mesmo folio; A enxerga depois do pull.
    await b.post(folio.folioRef, qty: 1, unit: 4500);
    expect(b.commands.balanceCents(folio.folioRef), 6900);
    b.drain();
    await a.pull();
    expect(a.store.charges(), hasLength(2));
    expect(a.commands.balanceCents(folio.folioRef), 6900);

    // Pull repetido é idempotente: nada muda, nada duplica.
    final again = await b.pull();
    expect(again.changed, isFalse);
    expect(b.store.folios(), hasLength(1));
    expect(b.store.charges(), hasLength(2));
  });

  test('reenvio com mesma idempotency_key/mutação não duplica', () async {
    final folio = await openOnA();
    final first = await a.post(folio.folioRef, idempotencyKey: 'cmd-1');
    final retry = await a.post(folio.folioRef, idempotencyKey: 'cmd-1');
    expect(retry.chargeRef, first.chargeRef);
    expect(a.store.charges(), hasLength(1));

    final chargeMutation = a.queue.last;
    a.drain();
    server.apply(chargeMutation); // replay após ACK perdido
    expect(server.charges, hasLength(1));

    await b.pull();
    expect(b.store.charges(), hasLength(1));
    expect(b.commands.balanceCents(folio.folioRef), 2400);
  });

  test('dois tablets lançam offline no mesmo folio e convergem', () async {
    final folio = await openOnA();
    a.drain();
    await b.pull();

    await a.post(folio.folioRef, qty: 1, unit: 1000);
    await b.post(folio.folioRef, qty: 1, unit: 2000);

    a.drain();
    final bPull = await b.pull();
    // Charge de A entra; o pendente de B não é sobrescrito nem perdido.
    expect(bPull.chargesInserted, 1);
    expect(b.store.charges(), hasLength(2));
    expect(b.commands.balanceCents(folio.folioRef), 3000);

    b.drain();
    await a.pull();
    expect(a.store.charges(), hasLength(2));
    expect(a.commands.balanceCents(folio.folioRef), 3000);
    expect(server.charges, hasLength(2));
  });

  test(
    'folio settled em A deixa de aceitar lançamento em B após pull',
    () async {
      final folio = await openOnA();
      a.drain();
      await b.pull();

      // Correção pendente em B não pode ressuscitar o folio fechado.
      await b.commands.correctFolio(
        folioRef: folio.folioRef,
        actor: coordenador,
        roomLabel: 'Q-99',
      );
      await a.commands.close(folioRef: folio.folioRef, actor: operador);
      a.drain();

      final result = await b.pull();
      expect(result.discardedPending, greaterThanOrEqualTo(1));
      expect(b.commands.folioByRef(folio.folioRef)?.state, FolioState.settled);
      await expectLater(
        b.post(folio.folioRef),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FOLIO_NOT_OPEN'),
        ),
      );
      b.drain();
      expect(
        server.folios.values.singleWhere(
          (f) => f['folio_ref'] == folio.folioRef,
        )['state'],
        'settled',
      );
    },
  );

  test(
    'abertura duplicada offline converge sem perda nem duplicidade',
    () async {
      final folioA = (await a.commands.openStay(
        stay: stay,
        sessionId: 'ses_a',
        actor: operador,
        folioRef: 'fol_a01',
      )).folio;
      final folioB = (await b.commands.openStay(
        stay: stay,
        sessionId: 'ses_b',
        actor: operador,
        folioRef: 'fol_b01',
      )).folio;
      await a.post(folioA.folioRef); // 2400
      await b.post(folioB.folioRef, qty: 1, unit: 4500);

      a.drain();
      b.drain(); // folio de B é barrado pelo índice único; charge sobe órfão
      expect(
        b.queue.map((m) => m.entityId),
        contains(folioRecordId('fol_b01')),
      );

      final result = await b.pull();
      expect(result.convergedDuplicates, 1);
      expect(b.commands.folioByRef('fol_b01')?.state, FolioState.transferred);
      expect(
        b.queue.map((m) => m.entityId),
        isNot(contains(folioRecordId('fol_b01'))),
      );
      // Charge de B migrou para o folio vigente; saldo completo em B.
      expect(b.commands.balanceCents('fol_a01'), 6900);
      await expectLater(
        b.post('fol_b01'),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FOLIO_NOT_OPEN'),
        ),
      );

      b.drain();
      await a.pull();
      expect(a.commands.balanceCents('fol_a01'), 6900);
      expect(a.store.charges(), hasLength(2));
      expect(
        server.folios.values.where((f) => f['state'] == 'open'),
        hasLength(1),
      );
      expect(server.charges.values.map((c) => c['folio_ref']).toSet(), {
        'fol_a01',
      });
    },
  );

  test(
    'duplicata de agência converge pela chave (agency_ref, period)',
    () async {
      await a.commands.openAgency(
        placeId: placeId,
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_a',
        actor: gerente,
        folioRef: 'fol_aga01',
      );
      await b.commands.openAgency(
        placeId: placeId,
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_b',
        actor: gerente,
        folioRef: 'fol_agb01',
      );
      a.drain();
      b.drain();

      final result = await b.pull();
      expect(result.convergedDuplicates, 1);
      expect(b.commands.folioByRef('fol_agb01')?.state, FolioState.transferred);
      expect(b.commands.folioByRef('fol_aga01')?.isOpen, isTrue);
      expect(b.commands.folioByRef('fol_aga01')?.accountTokenVerifier, isNull);
    },
  );

  test('void de A propaga e descarta correção pendente de B', () async {
    final folio = await openOnA();
    final charge = await a.post(folio.folioRef);
    a.drain();
    await b.pull();

    await b.commands.correctCharge(
      chargeRef: charge.chargeRef,
      actor: coordenador,
      qty: 3,
    );
    await a.commands.voidCharge(
      chargeRef: charge.chargeRef,
      actor: gerente,
      sessionId: 'ses_a',
      reason: 'lançamento duplicado',
    );
    a.drain();

    final result = await b.pull();
    expect(result.discardedPending, greaterThanOrEqualTo(1));
    expect(b.commands.balanceCents(folio.folioRef), 0);
    b.drain();
    final serverCharge = server.charges.values.singleWhere(
      (c) => c['charge_ref'] == charge.chargeRef,
    );
    expect(serverCharge['state'], 'voided');
    expect(serverCharge['qty'], 2);
  });

  test('mutação pendente do mesmo estágio não é sobrescrita', () async {
    final folio = await openOnA();
    final charge = await a.post(folio.folioRef);
    a.drain();
    await b.pull();

    await b.commands.correctCharge(
      chargeRef: charge.chargeRef,
      actor: coordenador,
      qty: 5,
    );
    await a.commands.correctCharge(
      chargeRef: charge.chargeRef,
      actor: coordenador,
      qty: 3,
    );
    a.drain();

    final result = await b.pull();
    expect(result.keptPending, greaterThanOrEqualTo(1));
    expect(b.store.charges().single.qty, 5);

    b.drain();
    await a.pull();
    expect(a.store.charges().single.qty, 5);
  });

  test('charge offline em folio que fechou não some na convergência', () async {
    final folio = await openOnA();
    a.drain();
    await b.pull();

    await b.post(folio.folioRef, qty: 1, unit: 4500); // offline, pendente
    await a.commands.close(folioRef: folio.folioRef, actor: operador);
    a.drain();

    await b.pull();
    expect(b.commands.folioByRef(folio.folioRef)?.state, FolioState.settled);
    // Consumo real lançado antes de saber do fechamento é preservado;
    // a divergência fica visível no saldo do folio encerrado.
    expect(b.commands.balanceCents(folio.folioRef), 4500);
    b.drain();
    await a.pull();
    expect(a.commands.balanceCents(folio.folioRef), 4500);
  });

  test(
    'linha de outro place ou malformada é ignorada sem travar o pull',
    () async {
      final store = InMemoryFolioStore();
      var fetches = 0;
      final syncDown = FolioSyncDown(
        fetch: (collection, filter, params) async {
          fetches++;
          if (collection != 'guest_folio') return [];
          return [
            {
              'id': 'fol_outro1',
              'folio_ref': 'fol_outro1',
              'place_id': 'plc_outro',
              'kind': 'agency',
              'agency_ref': 'ag_x',
              'period': '2026-12',
              'session_id': 'ses_x',
              'state': 'open',
              'opened_at': '2026-12-08T20:00:00.000Z',
            },
            {
              // stay sem room_label/verificador: malformado para o domínio
              'id': 'fol_ruim01',
              'folio_ref': 'fol_ruim01',
              'place_id': placeId,
              'kind': 'stay',
              'reservation_ref': 'res_x',
              'session_id': 'ses_x',
              'state': 'open',
              'opened_at': '2026-12-08T20:00:00.000Z',
            },
            {
              // agency no formato PocketBase: opcionais vazios ""/0
              'id': 'fol_ag0001',
              'folio_ref': 'fol_ag0001',
              'place_id': placeId,
              'kind': 'agency',
              'agency_ref': 'ag_synth01',
              'period': '2026-12',
              'reservation_ref': '',
              'room_label': '',
              'account_token_verifier': '',
              'credit_limit_cents': 0,
              'subfolios': null,
              'session_id': 'ses_x',
              'state': 'open',
              'opened_at': '2026-12-08T20:00:00.000Z',
            },
          ];
        },
        folios: store.folios,
        charges: store.charges,
        saveFolio: store.saveFolio,
        saveCharge: store.saveCharge,
        pendingEntityIds: () async => const {},
        discardPending: (_, _) async {},
        recordMutations: (_) async {},
        clock: () => DateTime.utc(2026, 12, 8, 21),
      );

      final result = await syncDown.pull(placeId);
      expect(result.foliosInserted, 1);
      expect(result.skipped, 2);
      expect(store.folios().single.folioRef, 'fol_ag0001');
      expect(store.folios().single.creditLimitCents, isNull);

      // Sem place ativo nem consulta o servidor.
      final before = fetches;
      expect((await syncDown.pull('  ')).changed, isFalse);
      expect(fetches, before);
    },
  );
  test('pull preserva account_token_issued_at da reemissão', () {
    final folio = folioFromRemoteRow({
      'id': 'fol_reemit1',
      'folio_ref': 'fol_reemit1',
      'place_id': placeId,
      'kind': 'stay',
      'reservation_ref': 'res_synth07',
      'room_label': 'Q-03',
      'account_token_verifier': 'verifier_synth_hash',
      // PocketBase devolve "AAAA-MM-DD HH:mm:ss.sssZ".
      'account_token_issued_at': '2026-12-09 20:00:00.000Z',
      'account_token_expires_at': '2026-12-10 20:00:00.000Z',
      'session_id': 'ses_synth02',
      'state': 'open',
      'opened_at': '2026-12-08 20:00:00.000Z',
    }, placeId: placeId);
    expect(folio, isNotNull);
    expect(folio!.accountTokenIssuedAt, DateTime.utc(2026, 12, 9, 20));
    expect(
      folio.toJson()['account_token_issued_at'],
      '2026-12-09T20:00:00.000Z',
    );
    // Legado sem issued_at ("" do PocketBase) continua legível.
    final legado = folioFromRemoteRow({
      'id': 'fol_legado1',
      'folio_ref': 'fol_legado1',
      'place_id': placeId,
      'kind': 'stay',
      'reservation_ref': 'res_synth08',
      'room_label': 'Q-04',
      'account_token_verifier': 'verifier_synth_hash',
      'account_token_issued_at': '',
      'session_id': 'ses_synth02',
      'state': 'open',
      'opened_at': '2026-12-08 20:00:00.000Z',
    }, placeId: placeId);
    expect(legado!.accountTokenIssuedAt, isNull);
  });
}

class _OnlineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => true;
  @override
  Stream<bool> get onReconnected => const Stream.empty();
}

class _CapturingSink implements SyncSink {
  _CapturingSink(this.applied);
  final List<OutboxOp> applied;
  @override
  Future<DateTime?> apply(OutboxOp op) async {
    applied.add(op);
    return DateTime.now().toUtc();
  }
}

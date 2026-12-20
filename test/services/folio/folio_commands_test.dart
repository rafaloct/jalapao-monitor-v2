import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/services/folio/folio_commands.dart';

// Dados 100% sintéticos (spec folio.md §6, FOL-01 Incremento 2).
void main() {
  late InMemoryFolioStore store;
  late List<SyncMutation> recorded;
  late FolioCommands commands;
  var refSeq = 0;

  const operador = FolioActor(id: 'op_synth', role: 'operador');
  const gerente = FolioActor(id: 'ger_synth', role: 'gerente');
  const coordenador = FolioActor(id: 'coord_synth', role: 'coordenador');
  const stay = FolioStaySnapshot(
    reservationRef: 'res_synth07',
    placeId: 'plc_synth_pou01',
    status: 'no_local',
    tableLabel: 'Q-03',
  );

  setUp(() {
    store = InMemoryFolioStore();
    recorded = [];
    refSeq = 0;
    commands = FolioCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      clock: () => DateTime.utc(2026, 12, 8, 20), // 17h BRT
      refGenerator: (prefix) =>
          '$prefix${(++refSeq).toString().padLeft(4, '0')}',
    );
  });

  Future<FolioOpenResult> openStay({int? creditLimitCents}) =>
      commands.openOnCheckIn(
        stay: stay,
        sessionId: 'ses_synth02',
        actor: operador,
        subfolios: const ['H-1', 'H-2'],
        creditLimitCents: creditLimitCents,
      );

  Future<FolioCharge> post(
    String folioRef, {
    int qty = 2,
    int unit = 1200,
    String? subfolioRef,
    String? idempotencyKey,
    String? serviceDate,
  }) => commands.postCharge(
    folioRef: folioRef,
    actor: operador,
    sessionId: 'ses_synth02',
    kind: ChargeKind.product,
    label: 'Cerveja 600ml',
    qty: qty,
    unitAmountCents: unit,
    subfolioRef: subfolioRef,
    stay: stay,
    idempotencyKey: idempotencyKey,
    serviceDate: serviceDate,
  );

  group('folio.open', () {
    test('cascata de check-in abre stay com token só no retorno', () async {
      final result = await openStay();
      expect(result.folio.state, FolioState.open);
      expect(result.folio.roomLabel, 'Q-03');
      expect(result.accountToken, isNotNull);
      // Só o verificador persiste; token em claro fora do payload.
      expect(
        result.folio.accountTokenVerifier,
        FolioCommands.tokenVerifier(result.accountToken!),
      );
      expect(recorded.single.entityType, OutboxStore.entityGuestFolio);
      expect(
        recorded.single.payload.values,
        isNot(contains(result.accountToken)),
      );
      expect(recorded.single.payload['id'], result.folio.folioRef);
      // LGPD-9: teto de 24h desde a emissão (opened_at).
      expect(FolioCommands.accountTokenTtl, const Duration(hours: 24));
      expect(
        result.folio.accountTokenExpiresAt,
        result.folio.openedAt.add(const Duration(hours: 24)),
      );
      expect(result.folio.accountTokenIssuedAt, result.folio.openedAt);
      expect(
        recorded.single.payload['account_token_issued_at'],
        result.folio.openedAt.toIso8601String(),
      );
    });

    test('cascata repetida devolve o folio vigente (idempotente)', () async {
      final first = await openStay();
      final second = await openStay();
      expect(second.folio.folioRef, first.folio.folioRef);
      expect(store.folios(), hasLength(1));
    });

    test('abertura explícita duplicada rejeita FOLIO_ALREADY_OPEN', () async {
      final first = await openStay();
      await expectLater(
        commands.openStay(
          stay: stay,
          sessionId: 'ses_synth02',
          actor: operador,
        ),
        throwsA(
          isA<FolioConflict>()
              .having((e) => e.code, 'code', 'FOLIO_ALREADY_OPEN')
              .having((e) => e.entityId, 'entityId', first.folio.folioRef),
        ),
      );
    });

    test('estadia fora do local rejeita STAY_NOT_IN_HOUSE', () async {
      await expectLater(
        commands.openStay(
          stay: const FolioStaySnapshot(
            reservationRef: 'res_synth08',
            placeId: 'plc_synth_pou01',
            status: 'reserva',
          ),
          sessionId: 'ses_synth02',
          actor: operador,
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'STAY_NOT_IN_HOUSE',
          ),
        ),
      );
    });

    test('agency abre sem token e colide por (agency_ref, period)', () async {
      final result = await commands.openAgency(
        placeId: 'plc_synth_pou01',
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_synth02',
        actor: gerente,
      );
      expect(result.accountToken, isNull);
      expect(result.folio.accountTokenVerifier, isNull);
      await expectLater(
        commands.openAgency(
          placeId: 'plc_synth_pou01',
          agencyRef: 'ag_synth01',
          period: '2026-12',
          sessionId: 'ses_synth02',
          actor: gerente,
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'FOLIO_ALREADY_OPEN',
          ),
        ),
      );
    });
  });

  group('charge.post', () {
    test('lança offline: projeção local + mutação na outbox', () async {
      final folio = (await openStay()).folio;
      final charge = await post(folio.folioRef, subfolioRef: 'H-1');
      expect(charge.amountCents, 2400);
      expect(charge.serviceDate, '2026-12-08'); // dia civil BRT
      expect(commands.balanceCents(folio.folioRef), 2400);
      expect(recorded.last.entityType, OutboxStore.entityFolioCharge);
      expect(recorded.last.payload['amount_cents'], 2400);
    });

    test('retry com mesma idempotency_key não duplica (F8)', () async {
      final folio = (await openStay()).folio;
      final first = await post(folio.folioRef, idempotencyKey: 'cmd-1');
      final retry = await post(folio.folioRef, idempotencyKey: 'cmd-1');
      expect(retry.chargeRef, first.chargeRef);
      expect(store.charges(), hasLength(1));
      expect(commands.balanceCents(folio.folioRef), 2400);
    });

    test('elegibilidade: checkout e folio fechado rejeitam (F2)', () async {
      final folio = (await openStay()).folio;
      await expectLater(
        commands.postCharge(
          folioRef: folio.folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          kind: ChargeKind.dinner,
          label: 'Jantar',
          qty: 1,
          unitAmountCents: 4500,
          stay: const FolioStaySnapshot(
            reservationRef: 'res_synth07',
            placeId: 'plc_synth_pou01',
            status: 'concluida',
          ),
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'STAY_NOT_IN_HOUSE',
          ),
        ),
      );
      await commands.close(folioRef: folio.folioRef, actor: operador);
      await expectLater(
        post(folio.folioRef),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FOLIO_NOT_OPEN'),
        ),
      );
    });

    test('subconta inexistente e credit_limit rejeitam nomeados', () async {
      final folio = (await openStay(creditLimitCents: 3000)).folio;
      await expectLater(
        post(folio.folioRef, subfolioRef: 'H-9'),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'SUBFOLIO_NOT_FOUND',
          ),
        ),
      );
      await post(folio.folioRef); // 2400 ≤ 3000
      await expectLater(
        post(folio.folioRef), // projetado 4800 > 3000
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'CREDIT_LIMIT_EXCEEDED',
          ),
        ),
      );
    });

    test(
      'service_date além de amanhã BRT rejeita CHARGE_DATE_INVALID',
      () async {
        final folio = (await openStay()).folio;
        await expectLater(
          post(folio.folioRef, serviceDate: '2026-12-10'),
          throwsA(
            isA<FolioConflict>().having(
              (e) => e.code,
              'code',
              'CHARGE_DATE_INVALID',
            ),
          ),
        );
        final tomorrow = await post(folio.folioRef, serviceDate: '2026-12-09');
        expect(tomorrow.serviceDate, '2026-12-09');
      },
    );

    test('seleção por lista só traz folios elegíveis (§1.4)', () async {
      final folio = (await openStay()).folio;
      await commands.openAgency(
        placeId: 'plc_synth_pou01',
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_synth02',
        actor: gerente,
      );
      final eligible = commands.eligibleFolios(
        placeId: 'plc_synth_pou01',
        staysByRef: {stay.reservationRef: stay},
      );
      expect(eligible, hasLength(2));
      final afterCheckout = commands.eligibleFolios(
        placeId: 'plc_synth_pou01',
        staysByRef: {
          stay.reservationRef: const FolioStaySnapshot(
            reservationRef: 'res_synth07',
            placeId: 'plc_synth_pou01',
            status: 'concluida',
          ),
        },
      );
      expect(
        afterCheckout.map((f) => f.folioRef),
        isNot(contains(folio.folioRef)),
      );
      expect(afterCheckout, hasLength(1)); // só a agência
    });
  });

  group('charge.void / charge.correct', () {
    test(
      'void_limit default 0: operador não estorna, gerente sim (F9)',
      () async {
        final folio = (await openStay()).folio;
        final charge = await post(folio.folioRef);
        await expectLater(
          commands.voidCharge(
            chargeRef: charge.chargeRef,
            actor: operador,
            sessionId: 'ses_synth02',
            reason: 'lançado em duplicidade',
          ),
          throwsA(
            isA<FolioConflict>().having(
              (e) => e.code,
              'code',
              'VOID_EXCEEDS_AUTHORITY',
            ),
          ),
        );
        final voided = await commands.voidCharge(
          chargeRef: charge.chargeRef,
          actor: gerente,
          sessionId: 'ses_synth02',
          reason: 'lançado em duplicidade',
        );
        expect(voided.state, ChargeState.voided);
        expect(commands.balanceCents(folio.folioRef), 0);
        // Nada se apaga: o charge continua na projeção como voided.
        expect(store.charges().single.state, ChargeState.voided);
      },
    );

    test('operador estorna dentro do limite e na mesma sessão', () async {
      final folio = (await openStay()).folio;
      final charge = await post(folio.folioRef, qty: 1, unit: 500);
      await expectLater(
        commands.voidCharge(
          chargeRef: charge.chargeRef,
          actor: operador,
          sessionId: 'ses_outra',
          reason: 'erro de lançamento',
          voidLimitCents: 1000,
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'VOID_EXCEEDS_AUTHORITY',
          ),
        ),
      );
      final voided = await commands.voidCharge(
        chargeRef: charge.chargeRef,
        actor: operador,
        sessionId: 'ses_synth02',
        reason: 'erro de lançamento',
        voidLimitCents: 1000,
      );
      expect(voided.state, ChargeState.voided);
    });

    test('correct exige corretor e recomputa o derivado', () async {
      final folio = (await openStay()).folio;
      final charge = await post(folio.folioRef);
      await expectLater(
        commands.correctCharge(
          chargeRef: charge.chargeRef,
          actor: gerente,
          qty: 3,
        ),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FORBIDDEN_ROLE'),
        ),
      );
      final corrected = await commands.correctCharge(
        chargeRef: charge.chargeRef,
        actor: coordenador,
        qty: 3,
        subfolioRef: 'H-2',
      );
      expect(corrected.amountCents, 3600);
      expect(corrected.subfolioRef, 'H-2');
      expect(commands.balanceCents(folio.folioRef), 3600);
    });
  });

  group('folio.close / transfer / correct', () {
    test('close com saldo exige unpaid+reason; saldo 0 settles', () async {
      final folio = (await openStay()).folio;
      await post(folio.folioRef);
      await expectLater(
        commands.close(folioRef: folio.folioRef, actor: operador),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'FOLIO_BALANCE_UNSETTLED',
          ),
        ),
      );
      final closed = await commands.close(
        folioRef: folio.folioRef,
        actor: operador,
        mode: 'unpaid',
        reason: 'saiu antes da recepção abrir',
      );
      expect(closed.state, FolioState.closedUnpaid);
      expect(closed.accountTokenExpiresAt, DateTime.utc(2026, 12, 8, 20));
    });

    test('close settles com pagamento misto derivado (F3)', () async {
      final folio = (await openStay()).folio;
      await post(folio.folioRef); // 2400
      final closed = await commands.close(
        folioRef: folio.folioRef,
        actor: operador,
        settlements: [
          FolioSettlement(
            folioRef: folio.folioRef,
            amountCents: 1000,
            settled: true,
          ),
          FolioSettlement(
            folioRef: folio.folioRef,
            amountCents: 1400,
            settled: true,
          ),
        ],
      );
      expect(closed.state, FolioState.settled);
      expect(closed.settledAt, isNotNull);
    });

    test('transfer migra saldo à agência, só gerente (F9)', () async {
      final folio = (await openStay()).folio;
      await post(folio.folioRef);
      final agency = (await commands.openAgency(
        placeId: 'plc_synth_pou01',
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_synth02',
        actor: gerente,
      )).folio;
      await expectLater(
        commands.transfer(
          folioRef: folio.folioRef,
          agencyFolioRef: agency.folioRef,
          actor: operador,
          reason: 'agência assumiu',
        ),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FORBIDDEN_ROLE'),
        ),
      );
      final transferred = await commands.transfer(
        folioRef: folio.folioRef,
        agencyFolioRef: agency.folioRef,
        actor: gerente,
        reason: 'agência assumiu o grupo',
      );
      expect(transferred.state, FolioState.transferred);
      expect(commands.balanceCents(folio.folioRef), 0);
      expect(commands.balanceCents(agency.folioRef), 2400);
    });

    test('transfer bloqueia com meal_order aberto (ORDER_PENDING)', () async {
      final folio = (await openStay()).folio;
      final agency = (await commands.openAgency(
        placeId: 'plc_synth_pou01',
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_synth02',
        actor: gerente,
      )).folio;
      store.seedOrder(
        MealOrder(
          orderRef: 'ord_synth03',
          folioRef: folio.folioRef,
          placeId: 'plc_synth_pou01',
          sessionId: 'ses_synth02',
          service: MealService.dinner,
          serviceDate: '2026-12-08',
          covers: 2,
          cutoffAt: DateTime.utc(2026, 12, 8, 19),
          source: MealOrderSource.appTablet,
          placedAt: DateTime.utc(2026, 12, 8, 18),
        ),
      );
      await expectLater(
        commands.transfer(
          folioRef: folio.folioRef,
          agencyFolioRef: agency.folioRef,
          actor: gerente,
          reason: 'agência assumiu',
        ),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'ORDER_PENDING'),
        ),
      );
    });

    test(
      'correctFolio: corretor altera, subconta com charge não sai',
      () async {
        final folio = (await openStay()).folio;
        await post(folio.folioRef, subfolioRef: 'H-1');
        await expectLater(
          commands.correctFolio(
            folioRef: folio.folioRef,
            actor: coordenador,
            subfolios: const ['H-2'],
          ),
          throwsA(
            isA<FolioConflict>().having(
              (e) => e.code,
              'code',
              'SUBFOLIO_HAS_CHARGES',
            ),
          ),
        );
        final corrected = await commands.correctFolio(
          folioRef: folio.folioRef,
          actor: coordenador,
          roomLabel: 'Q-04',
          creditLimitCents: 50000,
        );
        expect(corrected.roomLabel, 'Q-04');
        expect(corrected.creditLimitCents, 50000);
      },
    );

    test('ator de outro place é barrado (FORBIDDEN_PLACE)', () async {
      final folio = (await openStay()).folio;
      await expectLater(
        commands.postCharge(
          folioRef: folio.folioRef,
          actor: const FolioActor(
            id: 'op_outro',
            role: 'operador',
            placeId: 'plc_outro',
          ),
          sessionId: 'ses_synth02',
          kind: ChargeKind.dinner,
          label: 'Jantar',
          qty: 1,
          unitAmountCents: 4500,
          stay: stay,
        ),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FORBIDDEN_PLACE'),
        ),
      );
    });
  });

  group('reemissão do token /conta (§9, estadia >24h)', () {
    test('reemite revogando o anterior, TTL 24h da nova emissão', () async {
      var now = DateTime.utc(2026, 12, 8, 20);
      final cmds = FolioCommands(
        store: store,
        recordMutations: (m) async => recorded.addAll(m),
        clock: () => now,
        refGenerator: (prefix) => '${prefix}re01',
      );
      final opened = await cmds.openOnCheckIn(
        stay: stay,
        sessionId: 'ses_synth02',
        actor: operador,
      );
      // Estadia longa: 30h depois o token original já venceu.
      now = now.add(const Duration(hours: 30));
      final reissued = await cmds.reissueAccountToken(
        folioRef: opened.folio.folioRef,
        actor: operador,
        idempotencyKey: 'reissue-1',
      );
      expect(reissued.accountToken, isNotNull);
      expect(reissued.accountToken, isNot(opened.accountToken));
      expect(
        reissued.folio.accountTokenVerifier,
        FolioCommands.tokenVerifier(reissued.accountToken!),
      );
      expect(
        reissued.folio.accountTokenVerifier,
        isNot(opened.folio.accountTokenVerifier),
      );
      expect(reissued.folio.accountTokenIssuedAt, now);
      expect(
        reissued.folio.accountTokenExpiresAt,
        now.add(const Duration(hours: 24)),
      );
      // opened_at não muda: a âncora nova é issued_at.
      expect(reissued.folio.openedAt, opened.folio.openedAt);
      // Outbox preserva a reemissão sem o token em claro.
      final mutation = recorded.last;
      expect(mutation.entityType, OutboxStore.entityGuestFolio);
      expect(mutation.payload.values, isNot(contains(reissued.accountToken)));
      expect(
        mutation.payload['account_token_verifier'],
        reissued.folio.accountTokenVerifier,
      );
      expect(
        mutation.payload['account_token_issued_at'],
        now.toIso8601String(),
      );
      expect(store.folios().single.accountTokenIssuedAt, now);
      // Replay idempotente não reentrega o claro nem gira o verificador.
      final replay = await cmds.reissueAccountToken(
        folioRef: opened.folio.folioRef,
        actor: operador,
        idempotencyKey: 'reissue-1',
      );
      expect(replay.accountToken, isNull);
      expect(
        replay.folio.accountTokenVerifier,
        reissued.folio.accountTokenVerifier,
      );
    });

    test('agency e folio terminal recusam reemissão', () async {
      final agency = await commands.openAgency(
        placeId: 'plc_synth_pou01',
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_synth02',
        actor: gerente,
      );
      await expectLater(
        commands.reissueAccountToken(
          folioRef: agency.folio.folioRef,
          actor: operador,
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'FOLIO_KIND_INVALID',
          ),
        ),
      );
      final folio = (await openStay()).folio;
      await commands.close(folioRef: folio.folioRef, actor: operador);
      await expectLater(
        commands.reissueAccountToken(folioRef: folio.folioRef, actor: operador),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FOLIO_NOT_OPEN'),
        ),
      );
      await expectLater(
        commands.reissueAccountToken(
          folioRef: 'fol_inexistente',
          actor: operador,
        ),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FOLIO_NOT_FOUND'),
        ),
      );
    });

    test('operador de outro place não reemite (FORBIDDEN_PLACE)', () async {
      final folio = (await openStay()).folio;
      await expectLater(
        commands.reissueAccountToken(
          folioRef: folio.folioRef,
          actor: const FolioActor(
            id: 'op_outro',
            role: 'operador',
            placeId: 'plc_outro',
          ),
        ),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'FORBIDDEN_PLACE'),
        ),
      );
    });
  });

  group('persistência local (KeyValueFolioStore)', () {
    test('round-trip JSON sem PII e processed keys', () async {
      final kv = <String, String>{};
      final kvStore = KeyValueFolioStore(
        read: (key) => kv[key],
        write: (key, value) async => kv[key] = value,
        keys: () => kv.keys,
      );
      final kvCommands = FolioCommands(
        store: kvStore,
        recordMutations: (_) async {},
        clock: () => DateTime.utc(2026, 12, 8, 20),
        refGenerator: (prefix) => '${prefix}synth01',
      );
      final opened = await kvCommands.openOnCheckIn(
        stay: stay,
        sessionId: 'ses_synth02',
        actor: operador,
      );
      await kvCommands.postCharge(
        folioRef: opened.folio.folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        kind: ChargeKind.dinner,
        label: 'Jantar',
        qty: 2,
        unitAmountCents: 4500,
        stay: stay,
        idempotencyKey: 'cmd-kv-1',
      );
      expect(kvStore.folios().single.folioRef, opened.folio.folioRef);
      expect(kvStore.charges().single.amountCents, 9000);
      expect(kvStore.processedResult('cmd-kv-1'), isNotNull);
      expect(kv.values.join(), isNot(contains('guest_name')));
    });
  });
}

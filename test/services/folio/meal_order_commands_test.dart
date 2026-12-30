import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/services/folio/folio_commands.dart';
import 'package:jalapao_monitor/services/folio/meal_order_commands.dart';

// Dados 100% sintéticos (spec folio.md §4/§6.7–§6.8, FOL-01 Incremento 3).
void main() {
  late InMemoryFolioStore store;
  late List<SyncMutation> recorded;
  late FolioCommands folioCommands;
  late MealOrderCommands commands;
  var refSeq = 0;
  // 15h00 BRT de 2026-12-08 — antes do cutoff default das 16h.
  var now = DateTime.utc(2026, 12, 8, 18);

  const operador = FolioActor(id: 'op_synth', role: 'operador');
  const gerente = FolioActor(id: 'ger_synth', role: 'gerente');
  const stay = FolioStaySnapshot(
    reservationRef: 'res_synth07',
    placeId: 'plc_synth_pou01',
    status: 'no_local',
    tableLabel: 'Q-03',
    paxQty: 4,
  );

  String nextRef(String prefix) =>
      '$prefix${(++refSeq).toString().padLeft(4, '0')}';

  setUp(() {
    store = InMemoryFolioStore();
    recorded = [];
    refSeq = 0;
    now = DateTime.utc(2026, 12, 8, 18);
    folioCommands = FolioCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      clock: () => now,
      refGenerator: nextRef,
    );
    commands = MealOrderCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      clock: () => now,
      refGenerator: nextRef,
    );
  });

  Future<GuestFolio> openStay({int? creditLimitCents}) async =>
      (await folioCommands.openOnCheckIn(
        stay: stay,
        sessionId: 'ses_synth02',
        actor: operador,
        creditLimitCents: creditLimitCents,
      )).folio;

  Future<MealOrder> place(
    String folioRef, {
    MealService service = MealService.dinner,
    String? serviceDate,
    int covers = 4,
    int? unit = 4500,
    String? itemLabel = 'Jantar — frango caipira',
    MealOrderSource source = MealOrderSource.appTablet,
    String? sessionId = 'ses_synth02',
    FolioStaySnapshot? staySnapshot = stay,
    String? orderRef,
    String? mealCutoffLocal,
    String? idempotencyKey,
  }) => commands.placeOrder(
    folioRef: folioRef,
    actor: operador,
    sessionId: sessionId,
    service: service,
    serviceDate: serviceDate,
    covers: covers,
    itemLabel: itemLabel,
    unitAmountCents: unit,
    source: source,
    stay: staySnapshot,
    orderRef: orderRef,
    mealCutoffLocal: mealCutoffLocal,
    idempotencyKey: idempotencyKey,
  );

  Matcher conflict(String code) =>
      throwsA(isA<FolioConflict>().having((e) => e.code, 'code', code));

  group('order.place e cutoff (§6.7–§6.8, F4/F11)', () {
    test(
      'antes do cutoff: placed offline, cutoff_at derivado em UTC',
      () async {
        final folio = await openStay();
        final order = await place(folio.folioRef);
        expect(order.state, MealOrderState.placed);
        expect(order.serviceDate, '2026-12-08'); // dia civil BRT
        // 16:00 America/Sao_Paulo = 19:00 UTC — não vira 13h/19h local.
        expect(order.cutoffAt, DateTime.utc(2026, 12, 8, 19));
        expect(recorded.last.entityType, OutboxStore.entityMealOrder);
        expect(recorded.last.payload['id'], order.orderRef);
        expect(recorded.last.payload['covers'], 4);
        expect(store.orders().single.orderRef, order.orderRef);
      },
    );

    test('borda: 15h59m59 BRT aceita, 16h00 BRT recusa nomeado', () async {
      final folio = await openStay();
      now = DateTime.utc(2026, 12, 8, 18, 59, 59); // 15:59:59 BRT
      await place(folio.folioRef, covers: 2);
      now = DateTime.utc(2026, 12, 8, 19); // 16:00:00 BRT
      await expectLater(
        place(folio.folioRef, covers: 2),
        conflict('ORDER_CUTOFF_PASSED'),
      );
      expect(store.orders(), hasLength(1));
    });

    test('cutoff configurável por place e por chamada', () async {
      final folio = await openStay();
      // Place com cutoff ao meio-dia: às 15h BRT já fechou.
      final early = MealOrderCommands(
        store: store,
        recordMutations: (mutations) async => recorded.addAll(mutations),
        clock: () => now,
        refGenerator: nextRef,
        mealCutoffLocalForPlace: (placeId) =>
            placeId == 'plc_synth_pou01' ? '12:00' : null,
      );
      await expectLater(
        early.placeOrder(
          folioRef: folio.folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          service: MealService.dinner,
          covers: 2,
          stay: stay,
        ),
        conflict('ORDER_CUTOFF_PASSED'),
      );
      // Override explícito da config sincronizada vence o resolver.
      final order = await place(folio.folioRef, mealCutoffLocal: '17:30');
      expect(order.cutoffAt, DateTime.utc(2026, 12, 8, 20, 30));
    });

    test('jantar de amanhã usa o cutoff de amanhã', () async {
      final folio = await openStay();
      now = DateTime.utc(2026, 12, 8, 22); // 19h BRT, cutoff de hoje passou
      await expectLater(place(folio.folioRef), conflict('ORDER_CUTOFF_PASSED'));
      final tomorrow = await place(folio.folioRef, serviceDate: '2026-12-09');
      expect(tomorrow.cutoffAt, DateTime.utc(2026, 12, 9, 19));
    });

    test('service_date/cutoff/covers inválidos rejeitam 422', () async {
      final folio = await openStay();
      await expectLater(
        place(folio.folioRef, serviceDate: '2026-02-30'),
        conflict('ORDER_SERVICE_INVALID'),
      );
      await expectLater(
        place(folio.folioRef, mealCutoffLocal: '16h00'),
        conflict('ORDER_SERVICE_INVALID'),
      );
      await expectLater(
        place(folio.folioRef, covers: 0),
        conflict('ORDER_SERVICE_INVALID'),
      );
      await expectLater(
        place(folio.folioRef, itemLabel: 'x' * 81),
        conflict('ORDER_SERVICE_INVALID'),
      );
    });
  });

  group('elegibilidade (§6.7)', () {
    test('estadia fora do local e folio fechado rejeitam', () async {
      final folio = await openStay();
      await expectLater(
        place(
          folio.folioRef,
          staySnapshot: const FolioStaySnapshot(
            reservationRef: 'res_synth07',
            placeId: 'plc_synth_pou01',
            status: 'concluida',
            paxQty: 4,
          ),
        ),
        conflict('STAY_NOT_IN_HOUSE'),
      );
      // Snapshot de outra estadia não elegibiliza este folio.
      await expectLater(
        place(
          folio.folioRef,
          staySnapshot: const FolioStaySnapshot(
            reservationRef: 'res_outra',
            placeId: 'plc_synth_pou01',
            status: 'no_local',
            paxQty: 4,
          ),
        ),
        conflict('STAY_NOT_IN_HOUSE'),
      );
      await folioCommands.close(folioRef: folio.folioRef, actor: operador);
      await expectLater(place(folio.folioRef), conflict('FOLIO_NOT_OPEN'));
    });

    test('tourist_qr: covers até pax_qty, sem sessão (D4)', () async {
      final folio = await openStay();
      final order = await place(
        folio.folioRef,
        covers: 4,
        source: MealOrderSource.touristQr,
        sessionId: null,
      );
      expect(order.sessionId, isNull);
      await expectLater(
        place(
          folio.folioRef,
          covers: 5,
          source: MealOrderSource.touristQr,
          sessionId: null,
        ),
        conflict('ORDER_COVERS_EXCEEDED'),
      );
      // Operador pode encomendar acima do pax (grupo visitante etc.).
      final byOperator = await place(folio.folioRef, covers: 6);
      expect(byOperator.covers, 6);
    });

    test(
      'tourist_qr em folio agency e app_tablet sem sessão rejeitam',
      () async {
        final agency = (await folioCommands.openAgency(
          placeId: 'plc_synth_pou01',
          agencyRef: 'ag_synth01',
          period: '2026-12',
          sessionId: 'ses_synth02',
          actor: gerente,
        )).folio;
        await expectLater(
          commands.placeOrder(
            folioRef: agency.folioRef,
            actor: operador,
            service: MealService.dinner,
            covers: 10,
            source: MealOrderSource.touristQr,
          ),
          conflict('ORDER_SERVICE_INVALID'),
        );
        // Agência encomenda pelo operador normalmente (grupo em lote).
        final groupOrder = await commands.placeOrder(
          folioRef: agency.folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          service: MealService.dinner,
          covers: 10,
          unitAmountCents: 0,
        );
        expect(groupOrder.covers, 10);

        final folio = await openStay();
        await expectLater(
          place(folio.folioRef, sessionId: null),
          conflict('ORDER_SERVICE_INVALID'),
        );
      },
    );

    test('credit_limit vale no place (decisão de lançamento)', () async {
      final folio = await openStay(creditLimitCents: 10000);
      // 4 × 4500 = 18000 projetados > teto de 10000.
      await expectLater(
        place(folio.folioRef),
        conflict('CREDIT_LIMIT_EXCEEDED'),
      );
      // Refeição inclusa no pacote projeta zero e passa.
      final included = await place(folio.folioRef, unit: null);
      expect(included.projectedAmountCents, 0);
    });

    test('ator de outro place é barrado (FORBIDDEN_PLACE)', () async {
      final folio = await openStay();
      await expectLater(
        commands.placeOrder(
          folioRef: folio.folioRef,
          actor: const FolioActor(
            id: 'op_outro',
            role: 'operador',
            placeId: 'plc_outro',
          ),
          sessionId: 'ses_synth02',
          service: MealService.dinner,
          covers: 2,
          stay: stay,
        ),
        conflict('FORBIDDEN_PLACE'),
      );
    });
  });

  group('idempotência e chave natural (F8)', () {
    test('retry com mesma idempotency_key não duplica pedido', () async {
      final folio = await openStay();
      final first = await place(folio.folioRef, idempotencyKey: 'cmd-ord-1');
      final retry = await place(folio.folioRef, idempotencyKey: 'cmd-ord-1');
      expect(retry.orderRef, first.orderRef);
      expect(store.orders(), hasLength(1));
    });

    test('order_ref repetido sem a chave rejeita nomeado', () async {
      final folio = await openStay();
      await place(folio.folioRef, orderRef: 'ord_synth03');
      await expectLater(
        place(folio.folioRef, orderRef: 'ord_synth03'),
        conflict('ORDER_REF_ALREADY_EXISTS'),
      );
    });
  });

  group('order.confirm / order.cancel (§6.8)', () {
    test('confirm garante covers, inclusive depois do cutoff', () async {
      final folio = await openStay();
      final order = await place(folio.folioRef);
      now = DateTime.utc(2026, 12, 8, 19, 30); // 16:30 BRT, pós-cutoff
      final confirmed = await commands.confirmOrder(
        orderRef: order.orderRef,
        actor: operador,
      );
      expect(confirmed.state, MealOrderState.confirmed);
      expect(confirmed.confirmedAt, now);
      // Replay multi-tablet: confirmar de novo não duplica efeito.
      final replay = await commands.confirmOrder(
        orderRef: order.orderRef,
        actor: operador,
      );
      expect(replay.confirmedAt, now);
    });

    test('confirm de cancelado e de folio fechado rejeitam', () async {
      final folio = await openStay();
      final cancelled = await place(folio.folioRef, covers: 1);
      await commands.cancelOrder(
        orderRef: cancelled.orderRef,
        actor: operador,
        reason: 'grupo desistiu',
      );
      await expectLater(
        commands.confirmOrder(orderRef: cancelled.orderRef, actor: operador),
        conflict('ORDER_NOT_PLACED'),
      );

      final pending = await place(folio.folioRef, covers: 1);
      await folioCommands.close(folioRef: folio.folioRef, actor: operador);
      await expectLater(
        commands.confirmOrder(orderRef: pending.orderRef, actor: operador),
        conflict('FOLIO_NOT_OPEN'),
      );
      // Cancelar continua possível: limpeza de pedido pendente.
      final cleaned = await commands.cancelOrder(
        orderRef: pending.orderRef,
        actor: operador,
        reason: 'conta encerrada sem o jantar',
      );
      expect(cleaned.state, MealOrderState.cancelled);
    });

    test(
      'cancel exige reason; replay é seguro; fulfilled não cancela',
      () async {
        final folio = await openStay();
        final order = await place(folio.folioRef, covers: 2);
        await expectLater(
          commands.cancelOrder(
            orderRef: order.orderRef,
            actor: operador,
            reason: '  ',
          ),
          conflict('ORDER_CANCEL_REASON_REQUIRED'),
        );
        final cancelled = await commands.cancelOrder(
          orderRef: order.orderRef,
          actor: operador,
          reason: 'hóspede janta fora',
        );
        expect(cancelled.cancelledAt, now);
        final replay = await commands.cancelOrder(
          orderRef: order.orderRef,
          actor: operador,
          reason: 'hóspede janta fora',
        );
        expect(replay.state, MealOrderState.cancelled);

        final served = await place(folio.folioRef, covers: 2);
        await commands.confirmOrder(orderRef: served.orderRef, actor: operador);
        await commands.fulfillOrder(orderRef: served.orderRef, actor: operador);
        await expectLater(
          commands.cancelOrder(
            orderRef: served.orderRef,
            actor: operador,
            reason: 'tarde demais',
          ),
          conflict('ORDER_ALREADY_FULFILLED'),
        );
      },
    );

    test('pedido inexistente rejeita ORDER_NOT_FOUND', () async {
      await expectLater(
        commands.confirmOrder(orderRef: 'ord_nada', actor: operador),
        conflict('ORDER_NOT_FOUND'),
      );
    });
  });

  group('order.fulfill e cascata kitchen (§6.8, F4)', () {
    test('fulfill gera charge source=kitchen com kind do service', () async {
      final folio = await openStay();
      final order = await place(folio.folioRef);
      await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
      final result = await commands.fulfillOrder(
        orderRef: order.orderRef,
        actor: operador,
      );
      expect(result.order.state, MealOrderState.fulfilled);
      expect(result.order.fulfilledAt, now);
      final charge = result.charge;
      expect(charge.source, ChargeSource.kitchen);
      expect(charge.kind, ChargeKind.dinner);
      expect(charge.qty, 4);
      expect(charge.unitAmountCents, 4500);
      expect(charge.amountCents, 18000);
      expect(charge.orderRef, order.orderRef);
      expect(charge.label, 'Jantar — frango caipira');
      expect(charge.serviceDate, '2026-12-08');
      expect(charge.sessionId, 'ses_synth02'); // herdada do pedido
      expect(folioCommands.balanceCents(folio.folioRef), 18000);
      // Pedido e charge drenam juntos na mesma gravação da outbox.
      expect(recorded.sublist(recorded.length - 2).map((m) => m.entityType), [
        OutboxStore.entityMealOrder,
        OutboxStore.entityFolioCharge,
      ]);
    });

    test('kind mapeia lunch/breakfast e label default por serviço', () async {
      final folio = await openStay();
      for (final (service, kind, label) in [
        (MealService.lunch, ChargeKind.lunch, 'Almoço'),
        (MealService.breakfast, ChargeKind.breakfast, 'Café da manhã'),
      ]) {
        final order = await place(
          folio.folioRef,
          service: service,
          covers: 2,
          unit: 3000,
          itemLabel: null,
        );
        await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
        final result = await commands.fulfillOrder(
          orderRef: order.orderRef,
          actor: operador,
        );
        expect(result.charge.kind, kind);
        expect(result.charge.label, label);
      }
    });

    test('refeição inclusa (unit null) gera charge zero auditável', () async {
      final folio = await openStay();
      final order = await place(folio.folioRef, unit: null);
      await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
      final result = await commands.fulfillOrder(
        orderRef: order.orderRef,
        actor: operador,
      );
      expect(result.charge.amountCents, 0);
      expect(result.charge.source, ChargeSource.kitchen);
    });

    test('cascata NÃO bloqueia em credit_limit_cents', () async {
      final folio = await openStay(creditLimitCents: 10000);
      final order = await place(folio.folioRef, covers: 2); // 9000 ≤ teto
      await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
      // Consumo avulso empurra o saldo; o jantar já garantido é servido
      // e registrado mesmo estourando o teto (9000 + 2000 > 10000).
      await folioCommands.postCharge(
        folioRef: folio.folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        kind: ChargeKind.product,
        label: 'Cerveja 600ml',
        qty: 1,
        unitAmountCents: 2000,
        stay: stay,
      );
      final result = await commands.fulfillOrder(
        orderRef: order.orderRef,
        actor: operador,
      );
      expect(result.charge.amountCents, 9000);
      expect(folioCommands.balanceCents(folio.folioRef), 11000);
    });

    test('fulfill exige confirmed (placed/cancelled rejeitam)', () async {
      final folio = await openStay();
      final placed = await place(folio.folioRef, covers: 1);
      await expectLater(
        commands.fulfillOrder(orderRef: placed.orderRef, actor: operador),
        conflict('ORDER_NOT_CONFIRMED'),
      );
      await commands.cancelOrder(
        orderRef: placed.orderRef,
        actor: operador,
        reason: 'desistiu',
      );
      await expectLater(
        commands.fulfillOrder(orderRef: placed.orderRef, actor: operador),
        conflict('ORDER_NOT_CONFIRMED'),
      );
      expect(store.charges(), isEmpty);
    });

    test(
      'folio fechado: FOLIO_NOT_OPEN e pedido permanece confirmed',
      () async {
        final folio = await openStay();
        final order = await place(folio.folioRef, covers: 2);
        await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
        await folioCommands.close(folioRef: folio.folioRef, actor: operador);
        await expectLater(
          commands.fulfillOrder(orderRef: order.orderRef, actor: operador),
          conflict('FOLIO_NOT_OPEN'),
        );
        expect(
          commands.orderByRef(order.orderRef)!.state,
          MealOrderState.confirmed,
        );
        expect(store.charges(), isEmpty);
      },
    );

    test('replay de fulfill nunca lança o jantar em dobro (F8)', () async {
      final folio = await openStay();
      final order = await place(folio.folioRef, covers: 2);
      await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
      final first = await commands.fulfillOrder(
        orderRef: order.orderRef,
        actor: operador,
        idempotencyKey: 'cmd-fulfill-1',
      );
      final retryKey = await commands.fulfillOrder(
        orderRef: order.orderRef,
        actor: operador,
        idempotencyKey: 'cmd-fulfill-1',
      );
      final retryNoKey = await commands.fulfillOrder(
        orderRef: order.orderRef,
        actor: operador,
      );
      expect(retryKey.charge.chargeRef, first.charge.chargeRef);
      expect(retryNoKey.charge.chargeRef, first.charge.chargeRef);
      expect(store.charges(), hasLength(1));
      expect(folioCommands.balanceCents(folio.folioRef), 9000);
      // charge_ref da cascata deriva do order_ref: outro tablet
      // cumprindo o mesmo pedido gera o mesmo charge (dedupe F4).
      expect(first.charge.chargeRef, 'chg_${order.orderRef.substring(4)}');
    });

    test('pedido tourist_qr cumpre com sessão do operador', () async {
      final folio = await openStay();
      final order = await place(
        folio.folioRef,
        covers: 3,
        source: MealOrderSource.touristQr,
        sessionId: null,
      );
      await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
      final result = await commands.fulfillOrder(
        orderRef: order.orderRef,
        actor: operador,
        sessionId: 'ses_cozinha',
      );
      expect(result.charge.sessionId, 'ses_cozinha');
      expect(result.charge.source, ChargeSource.kitchen);
    });
  });

  group('covers da cozinha (§1.6/§12)', () {
    test('contagem por estado; só confirmed é compromisso', () async {
      final folio = await openStay();
      final a = await place(folio.folioRef, covers: 4);
      final b = await place(folio.folioRef, covers: 2);
      final c = await place(folio.folioRef, covers: 3);
      final d = await place(folio.folioRef, covers: 1);
      await commands.confirmOrder(orderRef: a.orderRef, actor: operador);
      await commands.confirmOrder(orderRef: b.orderRef, actor: operador);
      await commands.confirmOrder(orderRef: d.orderRef, actor: operador);
      await commands.fulfillOrder(orderRef: d.orderRef, actor: operador);
      await commands.cancelOrder(
        orderRef: c.orderRef,
        actor: operador,
        reason: 'janta fora',
      );
      // Outro serviço/dia não entra na contagem do jantar de hoje.
      await place(folio.folioRef, service: MealService.lunch, covers: 9);
      await place(folio.folioRef, serviceDate: '2026-12-09', covers: 9);

      final covers = commands.coversFor(
        placeId: 'plc_synth_pou01',
        serviceDate: '2026-12-08',
        service: MealService.dinner,
      );
      expect(covers.confirmed, 6);
      expect(covers.toPrepare, 6);
      expect(covers.fulfilled, 1);
      expect(covers.cancelled, 3);
      expect(covers.placed, 0);
      expect(
        commands.ordersForService(
          placeId: 'plc_synth_pou01',
          serviceDate: '2026-12-08',
          service: MealService.dinner,
        ),
        hasLength(4),
      );
      expect(commands.ordersForFolio(folio.folioRef), hasLength(6));
    });
  });

  group('integração ORDER_PENDING (§6.3)', () {
    Future<GuestFolio> openAgency() async => (await folioCommands.openAgency(
      placeId: 'plc_synth_pou01',
      agencyRef: 'ag_synth01',
      period: '2026-12',
      sessionId: 'ses_synth02',
      actor: gerente,
    )).folio;

    test('pedido real placed/confirmed bloqueia; cancelar libera', () async {
      final folio = await openStay();
      final agency = await openAgency();
      final order = await place(folio.folioRef, covers: 2);
      await expectLater(
        folioCommands.transfer(
          folioRef: folio.folioRef,
          agencyFolioRef: agency.folioRef,
          actor: gerente,
          reason: 'agência assumiu',
        ),
        conflict('ORDER_PENDING'),
      );
      await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
      await expectLater(
        folioCommands.transfer(
          folioRef: folio.folioRef,
          agencyFolioRef: agency.folioRef,
          actor: gerente,
          reason: 'agência assumiu',
        ),
        conflict('ORDER_PENDING'),
      );
      await commands.cancelOrder(
        orderRef: order.orderRef,
        actor: operador,
        reason: 'grupo não janta',
      );
      final transferred = await folioCommands.transfer(
        folioRef: folio.folioRef,
        agencyFolioRef: agency.folioRef,
        actor: gerente,
        reason: 'agência assumiu',
      );
      expect(transferred.state, FolioState.transferred);
    });

    test('fulfilled não bloqueia e charge kitchen migra à agência', () async {
      final folio = await openStay();
      final agency = await openAgency();
      final order = await place(folio.folioRef, covers: 2);
      await commands.confirmOrder(orderRef: order.orderRef, actor: operador);
      await commands.fulfillOrder(orderRef: order.orderRef, actor: operador);
      await folioCommands.transfer(
        folioRef: folio.folioRef,
        agencyFolioRef: agency.folioRef,
        actor: gerente,
        reason: 'agência assumiu o grupo',
      );
      expect(folioCommands.balanceCents(folio.folioRef), 0);
      expect(folioCommands.balanceCents(agency.folioRef), 9000);
      expect(store.charges().single.source, ChargeSource.kitchen);
    });
  });

  group('persistência local (KeyValueFolioStore)', () {
    test('round-trip do pedido sem PII', () async {
      final kv = <String, String>{};
      final kvStore = KeyValueFolioStore(
        read: (key) => kv[key],
        write: (key, value) async => kv[key] = value,
        keys: () => kv.keys,
      );
      final kvFolio = FolioCommands(
        store: kvStore,
        recordMutations: (_) async {},
        clock: () => now,
        refGenerator: nextRef,
      );
      final kvMeals = MealOrderCommands(
        store: kvStore,
        recordMutations: (_) async {},
        clock: () => now,
        refGenerator: nextRef,
      );
      final opened = await kvFolio.openOnCheckIn(
        stay: stay,
        sessionId: 'ses_synth02',
        actor: operador,
      );
      final order = await kvMeals.placeOrder(
        folioRef: opened.folio.folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        service: MealService.dinner,
        covers: 2,
        notes: '1 vegetariano',
        stay: stay,
        idempotencyKey: 'cmd-kv-ord-1',
      );
      await kvMeals.confirmOrder(orderRef: order.orderRef, actor: operador);
      final loaded = kvStore.orders().single;
      expect(loaded.state, MealOrderState.confirmed);
      expect(loaded.notes, '1 vegetariano');
      expect(loaded.cutoffAt, DateTime.utc(2026, 12, 8, 19));
      expect(kvStore.processedResult('cmd-kv-ord-1'), order.orderRef);
      expect(kv.values.join(), isNot(contains('guest_name')));
    });
  });
}

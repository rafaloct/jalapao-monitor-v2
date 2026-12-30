// UI do folio no tablet (FOL-01) — comandos reais sobre store em
// memória, dados 100% sintéticos, sem rede/Hive. Sem pumpAndSettle:
// snackbars e sync têm timers (AGENTS.md do repo).
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/models/menu_item.dart';
import 'package:jalapao_monitor/models/payment.dart';
import 'package:jalapao_monitor/utils/folio_labels.dart';
import 'package:jalapao_monitor/screens/folio_screen.dart';
import 'package:jalapao_monitor/widgets/folio_widgets.dart';
import 'package:jalapao_monitor/services/folio/folio_commands.dart';
import 'package:jalapao_monitor/services/folio/folio_operator.dart';
import 'package:jalapao_monitor/services/folio/folio_settlement.dart';
import 'package:jalapao_monitor/services/folio/folio_statement.dart';
import 'package:jalapao_monitor/services/folio/meal_order_commands.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:jalapao_monitor/utils/brt.dart';
import 'package:material_ui/material_ui.dart';

const _placeId = 'plc_synth_pou01';
const _gerente = FolioActor(id: 'ger_synth', role: 'gerente');
const _operador = FolioActor(id: 'op_synth', role: 'operador');

FolioStaySnapshot _stay(
  String ref,
  String label,
  String status, {
  String? stayCode,
  int paxQty = 4,
}) => FolioStaySnapshot(
  reservationRef: ref,
  placeId: _placeId,
  status: status,
  tableLabel: label,
  stayCode: stayCode,
  paxQty: paxQty,
);

class _Harness {
  _Harness({FolioActor actor = _gerente}) : _actor = actor {
    commands = FolioCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      refGenerator: (prefix) =>
          '$prefix${(++_refSeq).toString().padLeft(4, '0')}',
    );
    mealCommands = MealOrderCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      refGenerator: (prefix) =>
          '$prefix${(++_refSeq).toString().padLeft(4, '0')}',
    );
    settlement = FolioSettlementCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      refGenerator: (prefix) =>
          '$prefix${(++_refSeq).toString().padLeft(4, '0')}',
    );
    operator = FolioOperator(
      commands: commands,
      mealCommands: mealCommands,
      settlement: settlement,
      payments: store.payments,
      menuItemsLoader: (_) async => const [
        MenuItem(
          itemId: 'menu_synth_jantar',
          placeId: _placeId,
          category: 'refeicoes',
          name: 'Jantar',
          description: '',
          priceCents: 5000,
          photoIds: [],
          isAvailable: true,
          sortOrder: 1,
        ),
      ],
      issueStatement:
          ({required folio, required placeName, required statement}) async {
            issuedStatements.add(statement);
            return 'SYN-F-000001';
          },
      folios: store.folios,
      charges: store.charges,
      orders: store.orders,
      staysByRef: (_) => stays,
      staysOnSite: (_) => [
        for (final stay in stays.values.where((s) => s.isInHouse))
          StayWithoutFolio(stay: stay, paxQty: stay.paxQty),
      ],
      actor: () => _actor,
      sessionId: () => 'ses_synth02',
      pendingOutboxCount: () => recorded.length,
      syncError: () => null,
      forceSync: () async {},
    );
  }

  final FolioActor _actor;
  final store = InMemoryFolioStore();
  final recorded = <SyncMutation>[];
  final stays = <String, FolioStaySnapshot>{
    'res_synth01': _stay('res_synth01', 'Q-03', 'no_local'),
    'res_synth02': _stay(
      'res_synth02',
      'Q-04',
      'no_local',
      stayCode: 'G-2001',
      paxQty: 1,
    ),
    'res_synth03': _stay('res_synth03', 'Q-05', 'concluida'),
  };
  late final FolioCommands commands;
  late final MealOrderCommands mealCommands;
  late final FolioSettlementCommands settlement;
  late final FolioOperator operator;
  final issuedStatements = <FolioStatement>[];
  var _refSeq = 0;

  Future<GuestFolio> openStay(
    String reservationRef, {
    List<String> subfolios = const [],
  }) async {
    final result = await commands.openOnCheckIn(
      stay: stays[reservationRef]!.copyStatus('no_local'),
      sessionId: 'ses_synth02',
      actor: _operador,
      subfolios: subfolios,
    );
    return result.folio;
  }

  Future<FolioCharge> post(
    GuestFolio folio, {
    String label = 'Jantar',
    int qty = 1,
    int unit = 4500,
    ChargeKind kind = ChargeKind.dinner,
    String? subfolioRef,
  }) => commands.postCharge(
    folioRef: folio.folioRef,
    actor: _operador,
    sessionId: 'ses_synth02',
    kind: kind,
    label: label,
    qty: qty,
    unitAmountCents: unit,
    subfolioRef: subfolioRef,
    stay: stays[folio.reservationRef],
  );
}

extension on FolioStaySnapshot {
  FolioStaySnapshot copyStatus(String status) => FolioStaySnapshot(
    reservationRef: reservationRef,
    placeId: placeId,
    status: status,
    tableLabel: tableLabel,
    paxQty: paxQty,
  );
}

Future<void> _pump(
  WidgetTester tester,
  _Harness harness, {
  double height = 1600,
}) async {
  // Altura maior que o tablet p/ ListView construir as seções de
  // baixo; o teste de lista roda em 1280×800 (tamanho de campo).
  tester.view.physicalSize = Size(1280, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: JalapaoTheme.themeData,
      home: FolioScreen(
        operator: harness.operator,
        placeId: _placeId,
        placeName: 'Pousada Sintética',
      ),
    ),
  );
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await _settle(tester);
  await tester.tap(finder);
  await _settle(tester);
}

/// Snackbars têm timer de 5s: drena o relógio falso no fim do teste
/// p/ não sobrar timer pendente no teardown.
Future<void> _drain(WidgetTester tester) async {
  await tester.pump(const Duration(seconds: 12));
  await _settle(tester);
}

void main() {
  group('folio_labels', () {
    test('formata e lê moeda em centavos', () {
      expect(formatBrlCents(0), 'R\$ 0,00');
      expect(formatBrlCents(123456), 'R\$ 1.234,56');
      expect(formatBrlCents(-1000), '-R\$ 10,00');
      expect(parseBrlCents('45'), 4500);
      expect(parseBrlCents('45,9'), 4590);
      expect(parseBrlCents('45.90'), 4590);
      expect(parseBrlCents('R\$ 1.234,56'), 123456);
      expect(parseBrlCents('0,00'), 0);
      expect(parseBrlCents(''), isNull);
      expect(parseBrlCents('-5'), isNull);
      expect(parseBrlCents('1,234'), isNull);
      expect(parseBrlCents('abc'), isNull);
    });

    test('código da estadia e preço do cardápio (issue #375)', () {
      const items = [
        MenuItem(
          itemId: 'a',
          placeId: _placeId,
          category: 'refeicoes',
          name: 'Jantar',
          description: '',
          priceCents: 5000,
          photoIds: [],
          isAvailable: true,
          sortOrder: 1,
        ),
        MenuItem(
          itemId: 'b',
          placeId: _placeId,
          category: 'bebidas',
          name: 'Suco',
          description: '',
          priceCents: 1000,
          photoIds: [],
          isAvailable: false,
          sortOrder: 2,
        ),
      ];
      expect(menuItemForLabel(items, 'Jantar')?.priceCents, 5000);
      expect(menuItemForLabel(items, 'Suco'), isNull);
      expect(menuItemForLabel(items, 'Produto'), isNull);
      expect(brlInputText(5000), '50,00');
    });

    test('conflito nomeado vira frase de campo com o código', () {
      final message = folioConflictMessage(
        FolioConflict('ORDER_CUTOFF_PASSED', 409),
      );
      expect(message, contains('horário limite'));
      expect(message, contains('ORDER_CUTOFF_PASSED'));
    });
  });

  testWidgets('lista por seleção: elegível, não elegível e estadia sem conta', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay(
      'res_synth01',
      subfolios: const ['H-1', 'H-2'],
    );
    await harness.post(folio);
    final gone = await harness.openStay('res_synth03');

    await _pump(tester, harness, height: 800);

    expect(tester.takeException(), isNull);
    expect(find.text('Q-03'), findsOneWidget);
    expect(find.text('R\$ 45,00'), findsOneWidget);
    expect(find.text('Q-05'), findsOneWidget);
    expect(find.textContaining('Estadia não está no local'), findsOneWidget);
    expect(find.text('Estadias no local sem conta'), findsOneWidget);
    // Código da estadia inteiro e plural correto (tribunal 2026-12-18).
    expect(find.text('G-2001'), findsOneWidget);
    expect(find.textContaining('Q-04 · 1 pessoa'), findsOneWidget);
    // Offline-first visível: pendências da outbox na faixa.
    expect(find.textContaining('aguardando envio'), findsOneWidget);
    expect(gone.isOpen, isTrue);

    // Abertura de recuperação pela lista (nunca digitar quarto).
    await _tap(tester, find.byKey(const Key('folio_open_stay_res_synth02')));
    expect(find.textContaining('Subcontas separam'), findsOneWidget);
    await _tap(tester, find.byKey(const Key('folio_open_stay_confirm')));
    expect(find.text('Estadias no local sem conta'), findsNothing);
    expect(harness.store.folios().where((f) => f.isOpen).length, 3);
    await _drain(tester);
  });

  testWidgets('lança charge com tipo, valor, qtd. e subconta', (tester) async {
    final harness = _Harness();
    final folio = await harness.openStay(
      'res_synth01',
      subfolios: const ['H-1', 'H-2'],
    );
    await harness.post(folio);
    final before = harness.recorded.length;

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    expect(find.byKey(const Key('folio_balance')), findsOneWidget);
    expect(find.text('Saldo R\$ 45,00'), findsOneWidget);

    await _tap(tester, find.byKey(const Key('folio_post_charge')));
    await _tap(tester, find.byKey(const Key('folio_kind_product')));
    await tester.enterText(
      find.byKey(const Key('folio_charge_label')),
      'Cerveja 600ml',
    );
    await tester.enterText(
      find.byKey(const Key('folio_charge_amount')),
      '12,50',
    );
    await _settle(tester);
    await _tap(tester, find.byKey(const Key('folio_qty_plus')));
    await _tap(tester, find.byKey(const Key('folio_subfolio_H-1')));
    expect(find.textContaining('Saldo depois: R\$ 70,00'), findsOneWidget);

    await _tap(tester, find.byKey(const Key('folio_charge_confirm')));
    expect(find.text('Saldo R\$ 70,00'), findsOneWidget);
    expect(find.text('Cerveja 600ml'), findsOneWidget);
    expect(find.text('H-1 · R\$ 25,00'), findsOneWidget);
    // Comando registrou na outbox (offline-first).
    expect(harness.recorded.length, before + 1);
    expect(harness.recorded.last.entityType, OutboxStore.entityFolioCharge);
    await _drain(tester);
  });

  testWidgets('lançamento Jantar pré-preenche preço do cardápio editável', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(const Key('folio_post_charge')));
    await _tap(tester, find.byKey(const Key('folio_kind_dinner')));

    final amount = tester.widget<TextField>(
      find.byKey(const Key('folio_charge_amount')),
    );
    expect(amount.controller?.text, '50,00');
    expect(find.textContaining('Preço do cardápio'), findsOneWidget);
    await _drain(tester);
  });

  testWidgets('extrato estorna com motivo e saldo derivado cai', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');
    final charge = await harness.post(folio);

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(Key('folio_void_${charge.chargeRef}')));
    // Motivo obrigatório: confirmar nasce desabilitado.
    final confirm = tester.widget<FilledButton>(
      find.byKey(const Key('folio_reason_confirm')),
    );
    expect(confirm.onPressed, isNull);
    await tester.enterText(
      find.byKey(const Key('folio_reason_field')),
      'lançado em duplicidade',
    );
    await _settle(tester);
    await _tap(tester, find.byKey(const Key('folio_reason_confirm')));

    expect(find.textContaining('Estornado: lançado'), findsOneWidget);
    expect(find.text('Saldo R\$ 0,00'), findsOneWidget);
    expect(harness.store.charges().single.state, ChargeState.voided);
    await _drain(tester);
  });

  testWidgets('cozinha: covers a preparar, confirmar e servir lança', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');
    final tomorrow = civilDayKey(brtToday().add(const Duration(days: 1)));
    Future<MealOrder> place(int covers, {bool confirm = false}) async {
      final order = await harness.mealCommands.placeOrder(
        folioRef: folio.folioRef,
        actor: _operador,
        sessionId: 'ses_synth02',
        service: MealService.dinner,
        serviceDate: tomorrow,
        covers: covers,
        itemLabel: 'Jantar — frango caipira',
        unitAmountCents: 4500,
        stay: harness.stays['res_synth01'],
      );
      if (!confirm) return order;
      return harness.mealCommands.confirmOrder(
        orderRef: order.orderRef,
        actor: _operador,
      );
    }

    final placed = await place(4);
    final confirmed = await place(3, confirm: true);

    await _pump(tester, harness);
    await _tap(tester, find.text('Cozinha').first);
    await _tap(tester, find.byKey(const Key('folio_kitchen_tomorrow')));

    // Só confirmados são compromisso de preparo (§1.6).
    expect(
      tester
          .widget<Text>(
            find.byKey(const Key('folio_kitchen_to_prepare_dinner')),
          )
          .data,
      '3',
    );
    expect(find.textContaining('Q-03 · Jantar · 4 pratos'), findsOneWidget);

    await _tap(
      tester,
      find.byKey(Key('folio_order_confirm_${placed.orderRef}')),
    );
    expect(
      tester
          .widget<Text>(
            find.byKey(const Key('folio_kitchen_to_prepare_dinner')),
          )
          .data,
      '7',
    );

    await _tap(
      tester,
      find.byKey(Key('folio_order_fulfill_${confirmed.orderRef}')),
    );
    // Cascata: charge source=kitchen no extrato/saldo.
    final charges = harness.store.charges();
    expect(charges.single.source, ChargeSource.kitchen);
    expect(charges.single.amountCents, 3 * 4500);
    expect(harness.operator.balanceCents(folio.folioRef), 13500);
    await _drain(tester);
  });

  testWidgets('pedir refeição pela conta entra na cozinha', (tester) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(const Key('folio_place_order')));
    await _tap(tester, find.byKey(const Key('folio_order_tomorrow')));
    await tester.enterText(
      find.byKey(const Key('folio_order_item')),
      'Jantar — peixe',
    );
    await tester.enterText(
      find.byKey(const Key('folio_order_amount')),
      '50,00',
    );
    await _settle(tester);
    await _tap(tester, find.byKey(const Key('folio_order_confirm_place')));

    expect(find.text('Pedidos de refeição'), findsOneWidget);
    expect(find.textContaining('Jantar · 2 pratos'), findsOneWidget);
    expect(harness.store.orders().single.state, MealOrderState.placed);
    await _drain(tester);
  });

  testWidgets(
    'fechar: saldo 0 acerta; saldo > 0 oferece acerto e exige motivo',
    (tester) async {
      final harness = _Harness();
      final zero = await harness.openStay('res_synth01');
      final owing = await harness.openStay('res_synth02');
      await harness.post(owing, unit: 9000);

      await _pump(tester, harness);
      await _tap(tester, find.byKey(Key('folio_entry_${zero.folioRef}')));
      await _tap(tester, find.byKey(const Key('folio_close')));
      await _tap(tester, find.byKey(const Key('folio_close_settled')));
      expect(find.text('Acertada'), findsWidgets);
      expect(
        harness.store
            .folios()
            .firstWhere((f) => f.folioRef == zero.folioRef)
            .state,
        FolioState.settled,
      );

      await _tap(tester, find.byKey(const Key('folio_back')));
      await _tap(tester, find.byKey(Key('folio_entry_${owing.folioRef}')));
      await _tap(tester, find.byKey(const Key('folio_close')));
      // Acerto real do inc. 4 ligado: método + confirmar, sem aviso
      // de incremento futuro.
      expect(find.byKey(const Key('folio_settlement_pending')), findsNothing);
      expect(find.byKey(const Key('folio_settle_method_pix')), findsOneWidget);
      expect(find.byKey(const Key('folio_settle_confirm')), findsOneWidget);

      final unpaid = find.byKey(const Key('folio_close_unpaid'));
      await tester.ensureVisible(unpaid);
      await _settle(tester);
      expect(
        tester.widget<FolioActionButton>(unpaid).onPressed,
        isNull,
        reason: 'sem motivo não fecha sem acerto',
      );
      await tester.enterText(
        find.byKey(const Key('folio_close_unpaid_reason')),
        'saiu antes da recepção abrir',
      );
      await _settle(tester);
      await _tap(tester, unpaid);
      expect(find.text('Fechada sem acerto'), findsWidgets);
      expect(
        harness.store
            .folios()
            .firstWhere((f) => f.folioRef == owing.folioRef)
            .state,
        FolioState.closedUnpaid,
      );
      await _drain(tester);
    },
  );

  testWidgets('gerente transfere saldo p/ conta de agência', (tester) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');
    await harness.post(folio, unit: 9000);
    final agency = (await harness.commands.openAgency(
      placeId: _placeId,
      agencyRef: 'agencia-sintetica',
      period: FolioOperator.currentPeriod(),
      sessionId: 'ses_synth02',
      actor: _gerente,
    )).folio;

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(const Key('folio_close')));
    await _tap(
      tester,
      find.byKey(Key('folio_transfer_agency_${agency.folioRef}')),
    );
    await _tap(tester, find.byKey(const Key('folio_transfer_confirm')));
    await tester.enterText(
      find.byKey(const Key('folio_reason_field')),
      'agência confirmou faturamento',
    );
    await _settle(tester);
    await _tap(tester, find.byKey(const Key('folio_reason_confirm')));

    expect(find.text('Transferida p/ agência'), findsWidgets);
    expect(harness.operator.balanceCents(folio.folioRef), 0);
    expect(harness.operator.balanceCents(agency.folioRef), 9000);
    await _drain(tester);
  });

  testWidgets('acerto misto dinheiro+PIX zera saldo e liquida a conta', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');
    await harness.post(folio, unit: 9000);

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(const Key('folio_close')));

    // Parcela 1 (dinheiro, parcial): diálogo continua com o restante.
    await tester.enterText(
      find.byKey(const Key('folio_settle_amount')),
      '40,00',
    );
    await _settle(tester);
    await _tap(tester, find.byKey(const Key('folio_settle_confirm')));
    expect(find.text('Saldo R\$ 50,00'), findsWidgets);
    expect(
      harness.store
          .folios()
          .firstWhere((f) => f.folioRef == folio.folioRef)
          .state,
      FolioState.open,
      reason: 'parcial não liquida nem finge saldo zerado',
    );

    // Parcela 2 (PIX, restante): zera e liquida.
    await _tap(tester, find.byKey(const Key('folio_settle_method_pix')));
    await _tap(tester, find.byKey(const Key('folio_settle_confirm')));

    expect(find.text('Saldo R\$ 0,00'), findsOneWidget);
    expect(find.text('Acertada'), findsWidgets);
    expect(
      harness.store
          .folios()
          .firstWhere((f) => f.folioRef == folio.folioRef)
          .state,
      FolioState.settled,
    );
    final payments = harness.store.payments();
    expect(payments.length, 2);
    expect(
      payments.map((p) => p.methodRef),
      containsAll(['pm_dinheiro', 'pm_pix']),
    );
    expect(
      payments.every(
        (p) => p.linkedRef == folio.folioRef && p.state == PaymentState.settled,
      ),
      isTrue,
    );
    // Parcelas visíveis no extrato da tela.
    expect(find.text('Acerto (pagamentos)'), findsOneWidget);
    expect(find.text('Dinheiro'), findsOneWidget);
    expect(find.text('PIX'), findsOneWidget);
    // Payments registrados na outbox (offline-first).
    expect(
      harness.recorded
          .where((m) => m.entityType == OutboxStore.entityPayment)
          .length,
      2,
    );
    await _drain(tester);
  });

  testWidgets('acerto parcial mantém conta aberta com saldo correto', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');
    await harness.post(folio, unit: 9000);

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(const Key('folio_close')));
    await _tap(tester, find.byKey(const Key('folio_settle_method_pix')));
    await tester.enterText(
      find.byKey(const Key('folio_settle_amount')),
      '30,00',
    );
    await _settle(tester);
    await _tap(tester, find.byKey(const Key('folio_settle_confirm')));
    expect(find.text('Saldo R\$ 60,00'), findsWidgets);

    // Valor acima do saldo não registra parcela.
    await tester.enterText(
      find.byKey(const Key('folio_settle_amount')),
      '61,00',
    );
    await _settle(tester);
    expect(
      tester
          .widget<FolioActionButton>(
            find.byKey(const Key('folio_settle_confirm')),
          )
          .onPressed,
      isNull,
    );
    expect(harness.store.payments().length, 1);

    // Volta p/ detalhe: aberta, saldo derivado abatido da parcela.
    await _tap(tester, find.text('VOLTAR'));
    expect(find.text('Saldo R\$ 60,00'), findsOneWidget);
    expect(harness.operator.balanceCents(folio.folioRef), 6000);
    expect(
      harness.store
          .folios()
          .firstWhere((f) => f.folioRef == folio.folioRef)
          .state,
      FolioState.open,
    );
    expect(find.text('PIX'), findsOneWidget);
    await _drain(tester);
  });

  testWidgets('agência faturada fica pendente e só abate ao confirmar', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');
    await harness.post(folio, unit: 9000);

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(const Key('folio_close')));
    await _tap(tester, find.byKey(const Key('folio_settle_method_agencia')));
    await _tap(tester, find.byKey(const Key('folio_settle_confirm')));

    // Pendente não abate nem liquida: saldo integral, conta aberta.
    expect(find.text('Saldo R\$ 90,00'), findsOneWidget);
    expect(harness.operator.balanceCents(folio.folioRef), 9000);
    expect(harness.operator.pendingPaymentsCents(folio.folioRef), 9000);
    expect(
      harness.store
          .folios()
          .firstWhere((f) => f.folioRef == folio.folioRef)
          .state,
      FolioState.open,
    );
    expect(find.textContaining('Pendente de confirmação'), findsOneWidget);

    // Confirmar recebimento no extrato abate e liquida.
    final payment = harness.store.payments().single;
    expect(payment.state, PaymentState.authorized);
    await _tap(
      tester,
      find.byKey(Key('folio_payment_confirm_${payment.paymentRef}')),
    );
    expect(find.text('Saldo R\$ 0,00'), findsOneWidget);
    expect(
      harness.store
          .folios()
          .firstWhere((f) => f.folioRef == folio.folioRef)
          .state,
      FolioState.settled,
    );
    await _drain(tester);
  });

  testWidgets('imprimir extrato emite folio_statement itemizado', (
    tester,
  ) async {
    final harness = _Harness();
    final folio = await harness.openStay('res_synth01');
    await harness.post(folio, unit: 9000);
    await harness.operator.settle(
      folio: folio,
      methodRef: 'pm_pix',
      amountCents: 4000,
    );

    await _pump(tester, harness);
    await _tap(tester, find.byKey(Key('folio_entry_${folio.folioRef}')));
    await _tap(tester, find.byKey(const Key('folio_print_statement')));

    expect(find.textContaining('Extrato SYN-F-000001 emitido'), findsOneWidget);
    final statement = harness.issuedStatements.single;
    expect(statement.folioRef, folio.folioRef);
    expect(statement.charges.length, 1);
    expect(statement.payments.length, 1);
    expect(statement.payments.single.methodLabel, 'PIX');
    expect(statement.postedCents, 9000);
    expect(statement.paidCents, 4000);
    expect(statement.balanceCents, 5000);
    await _drain(tester);
  });

  test('operador: lote de agência pendente, confirmação liquida', () async {
    final harness = _Harness();
    final agency = (await harness.commands.openAgency(
      placeId: _placeId,
      agencyRef: 'agencia-sintetica',
      period: FolioOperator.currentPeriod(),
      sessionId: 'ses_synth02',
      actor: _gerente,
    )).folio;
    // Charge direto na conta de agência (transferência cobre o caminho
    // de estadia; aqui o foco é o lote).
    await harness.commands.postCharge(
      folioRef: agency.folioRef,
      actor: _gerente,
      sessionId: 'ses_synth02',
      kind: ChargeKind.dinner,
      label: 'Jantar grupo',
      qty: 1,
      unitAmountCents: 12000,
    );

    final batch = await harness.operator.settle(
      folio: agency,
      methodRef: 'pm_conta_agencia',
      amountCents: 12000,
    );
    expect(batch.payment.channel, PaymentChannel.agency);
    expect(batch.payment.state, PaymentState.authorized);
    expect(batch.balanceCents, 12000, reason: 'pendente não abate');
    expect(batch.folioSettled, isFalse);

    final confirmed = await harness.operator.confirmPayment(batch.payment);
    expect(confirmed.balanceCents, 0);
    expect(confirmed.folioSettled, isTrue);
  });
}

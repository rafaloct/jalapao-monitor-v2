import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/models/payment.dart';
import 'package:jalapao_monitor/services/folio/folio_commands.dart';
import 'package:jalapao_monitor/services/folio/folio_sync_down.dart';

// Dados 100% sintéticos: o segundo tablet baixa as parcelas do
// settlement (inc. 4) e não cobra de novo o que o primeiro acertou.
void main() {
  const placeId = 'plc_synth_pou01';

  GuestFolio folio({FolioState state = FolioState.settled}) => GuestFolio(
    folioRef: 'fol_synth01',
    placeId: placeId,
    kind: FolioKind.stay,
    reservationRef: 'res_synth07',
    roomLabel: 'Q-03',
    accountTokenVerifier: 'verifier_synth_hash',
    sessionId: 'ses_synth02',
    state: state,
    openedAt: DateTime.utc(2026, 12, 7, 20),
    settledAt: DateTime.utc(2026, 12, 8, 23),
  );

  Payment payment({PaymentState state = PaymentState.settled}) => Payment(
    paymentRef: 'pay_synth01',
    placeId: placeId,
    sessionId: 'ses_synth02',
    linkedRef: 'fol_synth01',
    methodRef: 'pm_pix',
    amountCents: 9000,
    channel: PaymentChannel.walkIn,
    state: state,
    authorizedAt: DateTime.utc(2026, 12, 8, 23),
    settledAt: state == PaymentState.authorized
        ? null
        : DateTime.utc(2026, 12, 8, 23),
  );

  FolioSyncDown syncDown(
    InMemoryFolioStore store,
    Map<String, List<Map<String, dynamic>>> remote,
  ) => FolioSyncDown(
    fetch: (collection, filter, params) async => remote[collection] ?? [],
    folios: store.folios,
    charges: store.charges,
    saveFolio: store.saveFolio,
    saveCharge: store.saveCharge,
    payments: store.payments,
    savePayment: store.savePayment,
    pendingEntityIds: () async => {},
    discardPending: (entityType, entityId) async {},
    recordMutations: (mutations) async {},
    clock: () => DateTime.utc(2026, 12, 9, 12),
  );

  test('pull baixa payment settled do outro tablet', () async {
    final store = InMemoryFolioStore();
    final result = await syncDown(store, {
      'guest_folio': [folio().toJson()],
      'folio_charge': [],
      'payments': [payment().toJson()],
    }).pull(placeId);
    expect(result.paymentsInserted, 1);
    expect(store.payments().single.state, PaymentState.settled);
    expect(store.payments().single.settledAmountCents, 9000);
  });

  test('payments inacessível não derruba o pull de folios', () async {
    // Servidor sem a migration do inc. 4: fetch de payments falha,
    // mas folio/charges continuam baixando.
    final store = InMemoryFolioStore();
    final sync = FolioSyncDown(
      fetch: (collection, filter, params) async {
        if (collection == 'payments') {
          throw StateError('collection not found');
        }
        return collection == 'guest_folio' ? [folio().toJson()] : [];
      },
      folios: store.folios,
      charges: store.charges,
      saveFolio: store.saveFolio,
      saveCharge: store.saveCharge,
      payments: store.payments,
      savePayment: store.savePayment,
      pendingEntityIds: () async => {},
      discardPending: (entityType, entityId) async {},
      recordMutations: (mutations) async {},
      clock: () => DateTime.utc(2026, 12, 9, 12),
    );
    final result = await sync.pull(placeId);
    expect(result.paymentsUnavailable, isTrue);
    expect(result.foliosInserted, 1);
    expect(store.folios(), hasLength(1));
  });

  test('estado do payment nunca regride no pull', () async {
    final store = InMemoryFolioStore();
    await store.saveFolio(folio());
    await store.savePayment(payment());
    final result = await syncDown(store, {
      'guest_folio': [folio().toJson()],
      'folio_charge': [],
      // Cópia velha authorized não ressuscita sobre settled local.
      'payments': [payment(state: PaymentState.authorized).toJson()],
    }).pull(placeId);
    expect(result.paymentsReplaced, 0);
    expect(store.payments().single.state, PaymentState.settled);
  });
}

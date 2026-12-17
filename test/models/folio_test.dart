import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/folio.dart';

// Dados 100% sintéticos (spec folio.md §2–§4, FOL-01 Incremento 1).
GuestFolio stayFolio({
  String folioRef = 'fol_synth01',
  String reservationRef = 'res_synth07',
  FolioState state = FolioState.open,
  List<String> subfolios = const ['H-1', 'H-2'],
}) {
  return GuestFolio(
    folioRef: folioRef,
    placeId: 'plc_synth_pou01',
    kind: FolioKind.stay,
    reservationRef: reservationRef,
    roomLabel: 'Q-03',
    subfolios: subfolios,
    accountTokenVerifier: 'verifier_synth_hash',
    sessionId: 'ses_synth02',
    state: state,
    openedAt: DateTime.utc(2026, 12, 8, 20),
  );
}

GuestFolio agencyFolio({
  String folioRef = 'fol_synth_ag01',
  String period = '2026-12',
}) {
  return GuestFolio(
    folioRef: folioRef,
    placeId: 'plc_synth_pou01',
    kind: FolioKind.agency,
    agencyRef: 'ag_synth01',
    period: period,
    sessionId: 'ses_synth02',
    openedAt: DateTime.utc(2026, 12, 1, 12),
  );
}

FolioCharge charge({
  String chargeRef = 'chg_synth11',
  String folioRef = 'fol_synth01',
  int qty = 2,
  int unitAmountCents = 1200,
  String? subfolioRef,
  ChargeState state = ChargeState.posted,
}) {
  return FolioCharge(
    chargeRef: chargeRef,
    folioRef: folioRef,
    placeId: 'plc_synth_pou01',
    sessionId: 'ses_synth02',
    kind: ChargeKind.product,
    label: 'Cerveja 600ml',
    qty: qty,
    unitAmountCents: unitAmountCents,
    subfolioRef: subfolioRef,
    serviceDate: '2026-12-08',
    source: ChargeSource.appTablet,
    state: state,
    postedAt: DateTime.utc(2026, 12, 8, 23),
  );
}

void main() {
  group('saldo derivado (§1.3)', () {
    test('soma só charges posted do folio e abate payments settled', () {
      final charges = [
        charge(chargeRef: 'chg_a', qty: 2, unitAmountCents: 1200),
        charge(chargeRef: 'chg_b', qty: 1, unitAmountCents: 4500),
        charge(
          chargeRef: 'chg_outro_folio',
          folioRef: 'fol_synth99',
          qty: 1,
          unitAmountCents: 9999,
        ),
      ];
      final balance = folioBalanceCents(
        folioRef: 'fol_synth01',
        charges: charges,
        settlements: const [
          FolioSettlement(
            folioRef: 'fol_synth01',
            amountCents: 2400,
            settled: true,
          ),
          // authorized pendente não abate (§5)
          FolioSettlement(
            folioRef: 'fol_synth01',
            amountCents: 4500,
            settled: false,
          ),
        ],
      );
      expect(balance, 2400 + 4500 - 2400);
    });

    test('pagamento misto liquida o folio (N payments)', () {
      final charges = [charge(qty: 1, unitAmountCents: 10000)];
      final balance = folioBalanceCents(
        folioRef: 'fol_synth01',
        charges: charges,
        settlements: const [
          FolioSettlement(
            folioRef: 'fol_synth01',
            amountCents: 4000,
            settled: true,
          ),
          FolioSettlement(
            folioRef: 'fol_synth01',
            amountCents: 6000,
            settled: true,
          ),
        ],
      );
      expect(balance, 0);
    });

    test('transferência retira o valor do folio de origem (§6.3)', () {
      final original = charge(qty: 1, unitAmountCents: 4500);
      final transferred = original.transferredTo('fol_synth_ag01');
      // A série guarda o lançamento original e o evento compensatório;
      // a leitura corrente usa a atribuição atual de cada charge_ref.
      final currentByRef = {transferred.chargeRef: transferred};
      expect(
        folioBalanceCents(
          folioRef: 'fol_synth01',
          charges: currentByRef.values,
        ),
        0,
      );
      expect(
        folioBalanceCents(
          folioRef: 'fol_synth_ag01',
          charges: currentByRef.values,
        ),
        4500,
      );
    });

    test('void retira o charge do somatório (§6.5)', () {
      final voided = charge(qty: 1, unitAmountCents: 4500).voided(
        at: DateTime.utc(2026, 12, 9),
        reason: 'lancamento duplicado',
        by: 'usr_synth_gerente',
      );
      expect(folioBalanceCents(folioRef: 'fol_synth01', charges: [voided]), 0);
      expect(
        () => voided.voided(
          at: DateTime.utc(2026, 12, 9),
          reason: 'de novo',
          by: 'usr_synth_gerente',
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'CHARGE_NOT_POSTED',
          ),
        ),
      );
    });

    test('correção recomputa amount_cents e ajusta o saldo (§6.6)', () {
      final corrected = charge(qty: 2, unitAmountCents: 1200).corrected(qty: 3);
      expect(corrected.amountCents, 3600);
      expect(
        folioBalanceCents(folioRef: 'fol_synth01', charges: [corrected]),
        3600,
      );
    });

    test('amount_cents divergente do derivado rejeita (§3/D5)', () {
      expect(
        () => FolioCharge(
          chargeRef: 'chg_synth_x',
          folioRef: 'fol_synth01',
          placeId: 'plc_synth_pou01',
          sessionId: 'ses_synth02',
          kind: ChargeKind.dinner,
          label: 'Jantar',
          qty: 2,
          unitAmountCents: 4500,
          amountCents: 8000,
          serviceDate: '2026-12-08',
          source: ChargeSource.kitchen,
          postedAt: DateTime.utc(2026, 12, 8, 23),
        ),
        throwsA(
          isA<FolioConflict>()
              .having((e) => e.code, 'code', 'CHARGE_AMOUNT_MISMATCH')
              .having((e) => e.httpStatus, 'httpStatus', 422),
        ),
      );
    });

    test('totais por subconta agregam só posted do folio (§2.1)', () {
      final totals = folioSubfolioTotalsCents(
        folioRef: 'fol_synth01',
        charges: [
          charge(chargeRef: 'chg_1', qty: 1, unitAmountCents: 4500),
          charge(
            chargeRef: 'chg_2',
            qty: 2,
            unitAmountCents: 1200,
            subfolioRef: 'H-1',
          ),
          charge(
            chargeRef: 'chg_3',
            qty: 1,
            unitAmountCents: 1200,
            subfolioRef: 'H-1',
            state: ChargeState.voided,
          ),
        ],
      );
      expect(totals, {null: 4500, 'H-1': 2400});
    });
  });

  group('validação estrutural do folio (§2/§6.1)', () {
    test('stay exige reservation_ref, room_label e verificador de token', () {
      expect(
        () => GuestFolio(
          folioRef: 'fol_synth02',
          placeId: 'plc_synth_pou01',
          kind: FolioKind.stay,
          roomLabel: 'Q-04',
          accountTokenVerifier: 'verifier_synth_hash',
          sessionId: 'ses_synth02',
          openedAt: DateTime.utc(2026, 12, 8),
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'FOLIO_KIND_INVALID',
          ),
        ),
      );
      expect(
        () => GuestFolio(
          folioRef: 'fol_synth02',
          placeId: 'plc_synth_pou01',
          kind: FolioKind.stay,
          reservationRef: 'res_synth08',
          accountTokenVerifier: 'verifier_synth_hash',
          sessionId: 'ses_synth02',
          openedAt: DateTime.utc(2026, 12, 8),
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'ROOM_LABEL_REQUIRED',
          ),
        ),
      );
    });

    test('agency não tem account_token e exige period YYYY-MM', () {
      expect(agencyFolio().accountTokenVerifier, isNull);
      expect(
        () => GuestFolio(
          folioRef: 'fol_synth_ag02',
          placeId: 'plc_synth_pou01',
          kind: FolioKind.agency,
          agencyRef: 'ag_synth01',
          period: '2026-12',
          accountTokenVerifier: 'verifier_synth_hash',
          sessionId: 'ses_synth02',
          openedAt: DateTime.utc(2026, 12, 1),
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'FOLIO_KIND_INVALID',
          ),
        ),
      );
      expect(
        () => agencyFolio(period: '12/2026'),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'FOLIO_KIND_INVALID',
          ),
        ),
      );
    });
  });

  group('chaves naturais e conflitos nomeados', () {
    test('segundo folio open da mesma estadia → FOLIO_ALREADY_OPEN', () {
      expect(
        () => FolioNaturalKeys.ensureFolioCanOpen(
          stayFolio(folioRef: 'fol_synth02'),
          [stayFolio()],
        ),
        throwsA(
          isA<FolioConflict>()
              .having((e) => e.code, 'code', 'FOLIO_ALREADY_OPEN')
              .having((e) => e.httpStatus, 'httpStatus', 409)
              .having((e) => e.entityId, 'entityId', 'fol_synth01'),
        ),
      );
    });

    test('folio terminal da estadia não bloqueia nova abertura', () {
      FolioNaturalKeys.ensureFolioCanOpen(stayFolio(folioRef: 'fol_synth02'), [
        stayFolio(state: FolioState.settled),
      ]);
    });

    test('agency: um open por (agency_ref, period)', () {
      expect(
        () => FolioNaturalKeys.ensureFolioCanOpen(
          agencyFolio(folioRef: 'fol_synth_ag02'),
          [agencyFolio()],
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'FOLIO_ALREADY_OPEN',
          ),
        ),
      );
      FolioNaturalKeys.ensureFolioCanOpen(
        agencyFolio(folioRef: 'fol_synth_ag03', period: '2027-01'),
        [agencyFolio()],
      );
    });

    test('charge_ref/order_ref repetidos rejeitam com entity_id', () {
      expect(
        () => FolioNaturalKeys.ensureChargeRefAvailable('chg_synth11', [
          charge(),
        ]),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'CHARGE_REF_ALREADY_EXISTS',
          ),
        ),
      );
      final order = MealOrder(
        orderRef: 'ord_synth03',
        folioRef: 'fol_synth01',
        placeId: 'plc_synth_pou01',
        sessionId: 'ses_synth02',
        service: MealService.dinner,
        serviceDate: '2026-12-08',
        covers: 4,
        unitAmountCents: 4500,
        cutoffAt: DateTime.utc(2026, 12, 8, 19),
        source: MealOrderSource.appTablet,
        placedAt: DateTime.utc(2026, 12, 8, 18),
      );
      expect(
        () => FolioNaturalKeys.ensureOrderRefAvailable('ord_synth03', [order]),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'ORDER_REF_ALREADY_EXISTS',
          ),
        ),
      );
    });

    test('subfolio fora da lista → SUBFOLIO_NOT_FOUND', () {
      FolioNaturalKeys.ensureSubfolioExists(stayFolio(), 'H-1');
      FolioNaturalKeys.ensureSubfolioExists(stayFolio(), null);
      expect(
        () => FolioNaturalKeys.ensureSubfolioExists(stayFolio(), 'H-9'),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'SUBFOLIO_NOT_FOUND',
          ),
        ),
      );
    });

    test('transfer com pedido aberto → ORDER_PENDING (§6.3)', () {
      final order = MealOrder(
        orderRef: 'ord_synth04',
        folioRef: 'fol_synth01',
        placeId: 'plc_synth_pou01',
        service: MealService.dinner,
        serviceDate: '2026-12-08',
        covers: 2,
        cutoffAt: DateTime.utc(2026, 12, 8, 19),
        source: MealOrderSource.touristQr,
        state: MealOrderState.confirmed,
        placedAt: DateTime.utc(2026, 12, 8, 18),
      );
      expect(
        () => FolioNaturalKeys.ensureNoPendingOrder('fol_synth01', [order]),
        throwsA(
          isA<FolioConflict>().having((e) => e.code, 'code', 'ORDER_PENDING'),
        ),
      );
    });
  });

  group('meal_order (§4)', () {
    test('tourist_qr sem session_id; app_tablet exige session_id (D4)', () {
      final touristOrder = MealOrder(
        orderRef: 'ord_synth05',
        folioRef: 'fol_synth01',
        placeId: 'plc_synth_pou01',
        service: MealService.dinner,
        serviceDate: '2026-12-08',
        covers: 2,
        cutoffAt: DateTime.utc(2026, 12, 8, 19),
        source: MealOrderSource.touristQr,
        placedAt: DateTime.utc(2026, 12, 8, 18),
      );
      expect(touristOrder.sessionId, isNull);
      expect(
        () => MealOrder(
          orderRef: 'ord_synth06',
          folioRef: 'fol_synth01',
          placeId: 'plc_synth_pou01',
          service: MealService.dinner,
          serviceDate: '2026-12-08',
          covers: 2,
          cutoffAt: DateTime.utc(2026, 12, 8, 19),
          source: MealOrderSource.appTablet,
          placedAt: DateTime.utc(2026, 12, 8, 18),
        ),
        throwsA(isA<FolioConflict>()),
      );
    });

    test('kind da cascata mapeia do service (§6.8)', () {
      expect(
        ChargeKindWire.fromMealService(MealService.dinner),
        ChargeKind.dinner,
      );
      expect(
        ChargeKindWire.fromMealService(MealService.lunch),
        ChargeKind.lunch,
      );
      expect(
        ChargeKindWire.fromMealService(MealService.breakfast),
        ChargeKind.breakfast,
      );
    });
  });
}

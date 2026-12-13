import 'tourist_origin.dart';

import 'package:hive/hive.dart';

part 'reservation.g.dart';

/// Status flow: reserva → no_local → concluida
///                      ↘ cancelada
@HiveType(typeId: 3)
class Reservation extends HiveObject {
  @HiveField(0)
  String id;

  @HiveField(1)
  String placeId;

  @HiveField(2)
  int paxQty;

  /// Nome do responsável pelo grupo (pode ser anônimo)
  @HiveField(3)
  String guestName;

  @HiveField(4)
  String? contactPhone;

  /// Horário agendado da reserva
  @HiveField(5)
  DateTime scheduledTime;

  /// Momento real do check-in (chegada ao local)
  @HiveField(6)
  DateTime? arrivalTime;

  /// Momento real do check-out (saída do local)
  @HiveField(7)
  DateTime? exitTime;

  /// 'reserva' | 'no_local' | 'concluida' | 'cancelada'
  @HiveField(8)
  String status;

  @HiveField(9)
  String? notes;

  @HiveField(10)
  String? tabletId;

  @HiveField(11)
  bool isSynced;

  /// true quando o check-out foi gerado automaticamente (não pelo fiscal)
  /// Dados estimados são mantidos no dataset mas marcados para exclusão na análise estatística rigorosa
  @HiveField(12)
  bool isEstimated;

  @HiveField(13)
  String? originCity;

  /// Mesa/comanda simples de restaurante (RES-01) — ex.: "Mesa 4", "Comanda 12".
  @HiveField(14)
  String? tableLabel;

  /// Canal da transação para o recibo (`receipt.md` §2):
  /// `walk_in` (entrada rápida) | `online` (reserva prévia/remota) |
  /// `agency` (agência/guia) | `courtesy` (cortesia).
  @HiveField(15)
  String? channel;

  /// PAY-6 — cobrança de diária (pousada): valor por noite em centavos
  /// no ato da cobrança. Com [nights] forma o total cobrado.
  @HiveField(16)
  int? dailyRateCents;

  @HiveField(17)
  int? nights;

  /// `order_ref` do pay-api quando cobrada via `mp_link`/`external` —
  /// referência opaca para conciliação com o ledger do gateway.
  @HiveField(18)
  String? paymentRefDiaria;

  /// `mp_link` | `external` | `dinheiro` | `pix_externo` | `outro` —
  /// o daily_close (RES-01) reconcilia `mercado_pago` × demais canais.
  @HiveField(19)
  String? paymentMethodDiaria;

  @HiveField(20)
  DateTime? diariaPaidAt;

  /// Origens do grupo (lista JSON de [OriginShare]) — grupos mistos.
  @HiveField(21)
  String? originsJson;

  Reservation({
    required this.id,
    required this.placeId,
    required this.paxQty,
    required this.guestName,
    this.contactPhone,
    required this.scheduledTime,
    this.arrivalTime,
    this.exitTime,
    this.status = 'reserva',
    this.notes,
    this.tabletId,
    this.isSynced = false,
    this.isEstimated = false,
    this.originCity,
    this.tableLabel,
    this.channel,
    this.dailyRateCents,
    this.nights,
    this.paymentRefDiaria,
    this.paymentMethodDiaria,
    this.diariaPaidAt,
    this.originsJson,
  });

  int? getDurationMinutes() {
    if (arrivalTime == null || exitTime == null) return null;
    return exitTime!.difference(arrivalTime!).inMinutes;
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'place_id': placeId,
    'pax_qty': paxQty,
    'guest_name': guestName,
    'contact_phone': contactPhone,
    'scheduled_time': scheduledTime.toUtc().toIso8601String(),
    'arrival_time': arrivalTime?.toUtc().toIso8601String(),
    'exit_time': exitTime?.toUtc().toIso8601String(),
    'status': status,
    'notes': notes,
    'tablet_id': tabletId,
    'is_estimated': isEstimated,
    'origin_city': originCity,
    'origins': TouristOrigins.toPayload(originsJson, pax: paxQty),
    if (tableLabel != null) 'table_label': tableLabel,
    if (channel != null) 'channel': channel,
    if (dailyRateCents != null) 'daily_rate_cents': dailyRateCents,
    if (nights != null) 'nights': nights,
    if (paymentRefDiaria != null) 'payment_ref_diaria': paymentRefDiaria,
    if (paymentMethodDiaria != null)
      'payment_method_diaria': paymentMethodDiaria,
    if (diariaPaidAt != null)
      'diaria_paid_at': diariaPaidAt!.toUtc().toIso8601String(),
  };

  Reservation copyWith({
    String? id,
    String? placeId,
    int? paxQty,
    String? guestName,
    String? contactPhone,
    DateTime? scheduledTime,
    DateTime? arrivalTime,
    DateTime? exitTime,
    String? status,
    String? notes,
    String? tabletId,
    bool? isSynced,
    bool? isEstimated,
    String? originCity,
    String? tableLabel,
    String? channel,
    int? dailyRateCents,
    int? nights,
    String? paymentRefDiaria,
    String? paymentMethodDiaria,
    DateTime? diariaPaidAt,
    String? originsJson,
    bool clearExitTime = false,
  }) {
    return Reservation(
      id: id ?? this.id,
      placeId: placeId ?? this.placeId,
      paxQty: paxQty ?? this.paxQty,
      guestName: guestName ?? this.guestName,
      contactPhone: contactPhone ?? this.contactPhone,
      scheduledTime: scheduledTime ?? this.scheduledTime,
      arrivalTime: arrivalTime ?? this.arrivalTime,
      exitTime: clearExitTime ? null : (exitTime ?? this.exitTime),
      status: status ?? this.status,
      notes: notes ?? this.notes,
      tabletId: tabletId ?? this.tabletId,
      isSynced: isSynced ?? this.isSynced,
      isEstimated: isEstimated ?? this.isEstimated,
      originCity: originCity ?? this.originCity,
      tableLabel: tableLabel ?? this.tableLabel,
      channel: channel ?? this.channel,
      dailyRateCents: dailyRateCents ?? this.dailyRateCents,
      nights: nights ?? this.nights,
      paymentRefDiaria: paymentRefDiaria ?? this.paymentRefDiaria,
      paymentMethodDiaria: paymentMethodDiaria ?? this.paymentMethodDiaria,
      diariaPaidAt: diariaPaidAt ?? this.diariaPaidAt,
      originsJson: originsJson ?? this.originsJson,
    );
  }
}

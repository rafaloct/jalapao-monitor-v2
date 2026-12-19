import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/tourist_origin.dart';
import '../widgets/place_sync_badge.dart';
import '../widgets/origin_picker.dart';
import '../models/daily_close.dart';
import '../models/enterprise_receipt.dart';
import '../models/place.dart';
import '../models/reservation.dart';
import '../providers/enterprise_provider.dart';
import '../providers/place_provider.dart';
import '../services/auth_service.dart';
import '../services/payments/order_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';
import '../utils/people_text.dart';
import '../widgets/today_events_banner.dart';
import '../widgets/ephemeral_code_badge.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/pax_selector.dart';
import '../widgets/pix_qr_dialog.dart';
import '../widgets/screen_header.dart';
import '../services/folio/folio_operator.dart';
import 'daily_close_history_screen.dart';
import 'folio_screen.dart';
import 'gestor_login_screen.dart';
import 'menu_comanda_screen.dart';
import '../widgets/sales_actions.dart';
import '../utils/brt.dart';
import '../services/device_session.dart';

class PlaceReservationScreen extends StatefulWidget {
  const PlaceReservationScreen({super.key});

  @override
  State<PlaceReservationScreen> createState() => _PlaceReservationScreenState();
}

class _PlaceReservationScreenState extends State<PlaceReservationScreen> {
  Place? _selectedPlace;

  /// Dia escolhido no calendário; `null` = "hoje", que acompanha a virada
  /// do dia BRT. Guardar `brtToday()` na criação do State deixava o tablet
  /// aberto de um dia para o outro operando o dia anterior (visto no T835:
  /// "13/12" em 14/12, reservas novas gravadas com a data de ontem).
  DateTime? _pickedDate;

  DateTime get _selectedDate => _pickedDate ?? brtToday();

  /// Ticker de 30s isolado — evita rebuild completo da tela a cada tick.
  final ValueNotifier<DateTime> _clock = ValueNotifier<DateTime>(
    DateTime.now(),
  );
  Timer? _tickTimer;

  @override
  void initState() {
    super.initState();
    _tickTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) _clock.value = DateTime.now();
    });
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _clock.dispose();
    super.dispose();
  }

  // ── Labels por tipo ───────────────────────────────────
  static String _unitLabel(String type) {
    switch (type) {
      case 'restaurante':
        return 'Pessoas';
      case 'pousada':
        return 'Hóspedes';
      case 'fazenda':
      case 'chacaras':
        return 'Pessoas do Grupo';
      case 'fervedouro':
      case 'cachoeira':
        return 'Pessoas';
      default:
        return 'Pessoas';
    }
  }

  // ── Trocar Local ─────────────────────────────────────
  Future<void> _confirmChangeSession(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: JalapaoTheme.background,
        title: const Text(
          'Trocar local?',
          style: TextStyle(color: JalapaoTheme.textSync),
        ),
        content: const Text(
          'Dados locais são mantidos. Você será redirecionado para a seleção de local.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancelar'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text(
              'Trocar',
              style: TextStyle(color: JalapaoTheme.error),
            ),
          ),
        ],
      ),
    );
    if (confirmed == true && context.mounted) {
      await context.read<PlaceProvider>().clearActiveSession();
    }
  }

  // ── Entrada Rápida Dialog ─────────────────────────────
  void _showQuickEntryDialog(PlaceProvider provider) {
    if (_selectedPlace == null) return;
    int paxCount = 1;
    // Valores via onChanged; TextField gerencia o controller internamente.
    final nextCode = provider.nextGroupCode;
    var origins = <OriginShare>[];
    final originSuggestions = context.read<PlaceProvider>().frequentOrigins(
      _selectedPlace!.id,
    );
    String tableLabel = '';
    final isRestaurant = _selectedPlace!.type == 'restaurante';

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          backgroundColor: JalapaoTheme.background,
          insetPadding: EdgeInsets.fromLTRB(
            24,
            24,
            24,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'ENTRADA RÁPIDA',
                    style: Theme.of(context).textTheme.displayMedium
                        ?.copyWith(color: JalapaoTheme.secondaryDeep),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _selectedPlace!.name,
                    style: const TextStyle(
                      fontSize: 14,
                      color: JalapaoTheme.textMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 10),
                  const StatusPill(
                    label: 'Sem reserva prévia — registra chegada imediata',
                    color: JalapaoTheme.secondaryDeep,
                    icon: Icons.bolt,
                  ),
                  const SizedBox(height: 20),
                  PaxSelector(
                    selectedCount: paxCount,
                    maxPax: _selectedPlace!.capacityTotal,
                    activeColor: JalapaoTheme.secondaryDeep,
                    label: _unitLabel(_selectedPlace!.type),
                    onChanged: (v) => setDialogState(() => paxCount = v),
                  ),
                  const SizedBox(height: 16),
                  EphemeralCodeBadge(code: nextCode),
                  const SizedBox(height: 10),
                  OriginField(
                    totalPax: paxCount,
                    value: origins,
                    suggestions: originSuggestions,
                    onChanged: (v) => setDialogState(() => origins = v),
                  ),
                  if (isRestaurant) ...[
                    const SizedBox(height: 10),
                    TextField(
                      decoration: const InputDecoration(
                        labelText: 'Mesa/Comanda (opcional)',
                        hintText: 'Ex: Mesa 4, Comanda 12',
                        prefixIcon: Icon(Icons.table_restaurant_outlined),
                      ),
                      onChanged: (v) => tableLabel = v,
                    ),
                  ],
                  const SizedBox(height: 24),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.pop(ctx),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                            side: const BorderSide(
                              color: JalapaoTheme.outline,
                              width: 1.5,
                            ),
                            foregroundColor: JalapaoTheme.textMuted,
                          ),
                          child: const Text('CANCELAR'),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        flex: 2,
                        child: SizedBox(
                          height: 56,
                          child: ElevatedButton.icon(
                            onPressed: paxCount > 0
                                ? () {
                                    HapticFeedback.mediumImpact();
                                    provider.quickEntry(
                                      placeId: _selectedPlace!.id,
                                      paxQty: paxCount,
                                      originCity: TouristOrigins.summary(
                                        TouristOrigins.scale(origins, paxCount),
                                      ),
                                      originsJson: TouristOrigins.encode(
                                        TouristOrigins.scale(origins, paxCount),
                                      ),
                                      tableLabel: tableLabel,
                                    );
                                    Navigator.pop(ctx);
                                  }
                                : null,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: JalapaoTheme.secondaryDeep,
                              foregroundColor: JalapaoTheme.onPrimary,
                            ),
                            icon: const Icon(Icons.login, size: 20),
                            label: const Text(
                              'REGISTRAR ENTRADA',
                              style: TextStyle(fontWeight: FontWeight.w700),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ── Nova Reserva Dialog ───────────────────────────────
  void _showAddReservationDialog(PlaceProvider provider) {
    if (_selectedPlace == null) return;

    // Valores via onChanged; TextField gerencia os controllers internamente.
    // Nome opcional; Anônimo explícito grava só o código G-####.
    String guestName = '';
    String phone = '';
    String notes = '';
    var origins = <OriginShare>[];
    final originSuggestions = context.read<PlaceProvider>().frequentOrigins(
      _selectedPlace!.id,
    );
    String tableLabel = '';
    int paxCount = 1;
    // Anônimo é escolha explícita do operador (tribunal 2026-12-18):
    // nasce desligado e nunca desativa o Nome em silêncio.
    bool isAnonymous = false;
    DateTime scheduledDate = _selectedDate;
    TimeOfDay scheduledTime = TimeOfDay.now();
    final isRestaurant = _selectedPlace!.type == 'restaurante';

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          backgroundColor: JalapaoTheme.background,
          insetPadding: EdgeInsets.fromLTRB(
            24,
            24,
            24,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'NOVA RESERVA',
                    style: Theme.of(context).textTheme.displayMedium
                        ?.copyWith(color: JalapaoTheme.primaryDeep),
                  ),
                  Text(
                    _selectedPlace!.name,
                    style: const TextStyle(
                      fontSize: 14,
                      color: JalapaoTheme.textMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      Expanded(
                        child: SizedBox(
                          height: 54,
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final picked = await showDatePicker(
                                context: ctx,
                                initialDate: scheduledDate,
                                firstDate: DateTime.now().subtract(
                                  const Duration(days: 1),
                                ),
                                lastDate: DateTime.now().add(
                                  const Duration(days: 365),
                                ),
                              );
                              if (picked != null) {
                                setDialogState(() => scheduledDate = picked);
                              }
                            },
                            icon: const Icon(Icons.calendar_today, size: 20),
                            label: Text(
                              DateFormat('dd/MM/yyyy').format(scheduledDate),
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 15,
                                fontFeatures: JalapaoTheme.tabularFigures,
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: SizedBox(
                          height: 54,
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final picked = await showTimePicker(
                                context: ctx,
                                initialTime: scheduledTime,
                              );
                              if (picked != null) {
                                setDialogState(() => scheduledTime = picked);
                              }
                            },
                            icon: const Icon(Icons.schedule, size: 20),
                            label: Text(
                              '${scheduledTime.hour.toString().padLeft(2, '0')}:${scheduledTime.minute.toString().padLeft(2, '0')}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 15,
                                fontFeatures: JalapaoTheme.tabularFigures,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Center(
                    child: PaxSelector(
                      selectedCount: paxCount,
                      maxPax: _selectedPlace!.capacityTotal,
                      activeColor: JalapaoTheme.primaryDeep,
                      label: _unitLabel(_selectedPlace!.type),
                      onChanged: (v) => setDialogState(() => paxCount = v),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          decoration: const InputDecoration(
                            labelText: 'Nome do responsável (opcional)',
                            hintText: 'Vazio = código G-#### na reserva',
                            prefixIcon: Icon(Icons.person_outline),
                          ),
                          onChanged: (v) => setDialogState(() {
                            guestName = v;
                            // Digitar nome desfaz o Anônimo às claras.
                            if (v.trim().isNotEmpty) isAnonymous = false;
                          }),
                        ),
                      ),
                      const SizedBox(width: 10),
                      SizedBox(
                        height: 56,
                        child: Semantics(
                          button: true,
                          selected: isAnonymous,
                          label: isAnonymous
                              ? 'Reserva anônima ativada: identificada por '
                                    'código, sem nome. Toque para desativar.'
                              : 'Ativar reserva anônima: identificada por '
                                    'código, sem nome.',
                          child: ElevatedButton(
                            onPressed: () => setDialogState(
                              () => isAnonymous = !isAnonymous,
                            ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: isAnonymous
                                  ? JalapaoTheme.primaryDeep
                                  : JalapaoTheme.surface,
                              foregroundColor: isAnonymous
                                  ? JalapaoTheme.onPrimary
                                  : JalapaoTheme.primaryDeep,
                              side: const BorderSide(
                                color: JalapaoTheme.primaryDeep,
                                width: 1.5,
                              ),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                            ),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  isAnonymous
                                      ? Icons.check_circle
                                      : Icons.person_outline,
                                  size: 20,
                                ),
                                const Text(
                                  'Anônimo',
                                  style: TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    isAnonymous
                        ? 'Reserva anônima: será identificada por código '
                              'G-#### e o nome não será gravado. Digitar um '
                              'nome desativa o Anônimo.'
                        : 'Sem nome, a reserva é identificada por código '
                              'G-####. Toque em Anônimo para deixar isso '
                              'explícito.',
                    style: const TextStyle(
                      fontSize: 14,
                      color: JalapaoTheme.textMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    decoration: const InputDecoration(
                      labelText: 'Telefone (opcional)',
                      prefixIcon: Icon(Icons.phone_outlined),
                    ),
                    keyboardType: TextInputType.phone,
                    onChanged: (v) => phone = v,
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    decoration: const InputDecoration(
                      labelText: 'Observações (opcional)',
                      prefixIcon: Icon(Icons.note_outlined),
                    ),
                    maxLines: 2,
                    onChanged: (v) => notes = v,
                  ),
                  const SizedBox(height: 12),
                  OriginField(
                    totalPax: paxCount,
                    value: origins,
                    suggestions: originSuggestions,
                    onChanged: (v) => setDialogState(() => origins = v),
                  ),
                  if (isRestaurant) ...[
                    const SizedBox(height: 12),
                    TextField(
                      decoration: const InputDecoration(
                        labelText: 'Mesa/Comanda (opcional)',
                        prefixIcon: Icon(Icons.table_restaurant_outlined),
                        hintText: 'Ex: Mesa 4, Comanda 12',
                      ),
                      onChanged: (v) => tableLabel = v,
                    ),
                  ],
                  const SizedBox(height: 22),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.pop(ctx),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                            side: const BorderSide(
                              color: JalapaoTheme.outline,
                              width: 1.5,
                            ),
                            foregroundColor: JalapaoTheme.textMuted,
                          ),
                          child: const Text('CANCELAR'),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        flex: 2,
                        child: SizedBox(
                          height: 56,
                          child: ElevatedButton(
                            onPressed: paxCount > 0
                                ? () async {
                                    HapticFeedback.mediumImpact();
                                    final dt = DateTime(
                                      scheduledDate.year,
                                      scheduledDate.month,
                                      scheduledDate.day,
                                      scheduledTime.hour,
                                      scheduledTime.minute,
                                    );
                                    final String name =
                                        (isAnonymous ||
                                            guestName.trim().isEmpty)
                                        ? await provider.generateNextGroupCode()
                                        : guestName.trim();
                                    await provider.addReservation(
                                      placeId: _selectedPlace!.id,
                                      paxQty: paxCount,
                                      guestName: name,
                                      scheduledTime: dt,
                                      contactPhone: phone.isEmpty
                                          ? null
                                          : phone,
                                      notes: notes.isEmpty ? null : notes,
                                      originCity: TouristOrigins.summary(
                                        TouristOrigins.scale(origins, paxCount),
                                      ),
                                      originsJson: TouristOrigins.encode(
                                        TouristOrigins.scale(origins, paxCount),
                                      ),
                                      tableLabel: tableLabel.isEmpty
                                          ? null
                                          : tableLabel,
                                    );
                                    if (ctx.mounted) Navigator.pop(ctx);
                                  }
                                : null,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: JalapaoTheme.primaryDeep,
                            ),
                            child: const Text(
                              'CONFIRMAR RESERVA',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 15,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ── Check-out com cobrança + recibo (RES-01) ──────────
  /// `no_local → concluida` + `receipt` não-fiscal emitido (GH-85) via
  /// `PrinterAdapter` pela fila física. Cortesia = documento sem cobrança
  /// (`channel=courtesy`); método selecionado registra `payment settled`.
  ///
  /// PAY-6 — cobra diária da reserva: amount = rate/noite × noites via
  /// pay-api (`module=diaria`, mp_link c/ split ou external fee=0) e grava
  /// payment_ref_diaria/payment_method_diaria/diaria_paid_at no registro
  /// PB `reservations` (daily_close RES-01 concilia por método).
  Future<void> _showChargeDailyDialog(Reservation r) async {
    final place = _selectedPlace;
    if (place == null) return;
    final pb = DeviceSession.client();
    int rateCents = 0;
    try {
      final rec = await pb.collection('places').getOne(place.id);
      rateCents = (rec.data['daily_rate_cents'] as num?)?.toInt() ?? 0;
    } catch (_) {}
    if (!mounted) return;

    final nightsCtrl = TextEditingController(text: '1');
    final rateCtrl = TextEditingController(
      text: rateCents > 0
          ? (rateCents / 100).toStringAsFixed(2).replaceAll('.', ',')
          : '',
    );
    String method =
        'auto'; // auto=mp_link→external | dinheiro|pix_externo|outro
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) {
          int nights = int.tryParse(nightsCtrl.text) ?? 1;
          final rateReais =
              double.tryParse(rateCtrl.text.replaceAll(',', '.')) ?? 0;
          final total = (rateReais * nights * 100).round();
          return AlertDialog(
            title: const Text('Cobrar diária'),
            content: SizedBox(
              width: 380,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${r.guestName} · ${place.name}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: nightsCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Noites'),
                    onChanged: (_) => setD(() {}),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: rateCtrl,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(
                      labelText: 'Valor por noite (R\$)',
                    ),
                    onChanged: (_) => setD(() {}),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: method,
                    decoration: const InputDecoration(labelText: 'Pagamento'),
                    items: const [
                      DropdownMenuItem(
                        value: 'auto',
                        child: Text('PIX MP / externo (pay-api)'),
                      ),
                      DropdownMenuItem(
                        value: 'dinheiro',
                        child: Text('Dinheiro'),
                      ),
                      DropdownMenuItem(
                        value: 'pix_externo',
                        child: Text('PIX manual'),
                      ),
                      DropdownMenuItem(value: 'outro', child: Text('Outro')),
                    ],
                    onChanged: (v) => setD(() => method = v ?? 'auto'),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    'TOTAL: R\$ ${(total / 100).toStringAsFixed(2).replaceAll('.', ',')}',
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('CANCELAR'),
              ),
              ElevatedButton(
                onPressed: total > 0 ? () => Navigator.pop(ctx, true) : null,
                child: const Text('COBRAR'),
              ),
            ],
          );
        },
      ),
    );
    if (ok != true || !mounted) return;

    final nights = int.tryParse(nightsCtrl.text) ?? 1;
    final rateReais = double.tryParse(rateCtrl.text.replaceAll(',', '.')) ?? 0;
    final totalCents = (rateReais * nights * 100).round();
    nightsCtrl.dispose();
    rateCtrl.dispose();

    try {
      String payMethod;
      String? payRef;
      if (method == 'auto') {
        final api = PayApiClient();
        final svc = OrderChargeService(api: api);
        final res = await svc.charge(
          placeId: place.id,
          module: 'diaria',
          amountCents: totalCents,
          product: 'diaria',
          description: 'Diária ${r.guestName} ($nights noite(s))',
        );
        payRef = res.order.orderRef;
        payMethod = res.order.method;
        if (res.needsPixDisplay) {
          // PIX MP pendente: registra awaiting antes do dialogo para nunca perder o order_ref.
          r
            ..dailyRateCents = (rateReais * 100).round()
            ..nights = nights
            ..paymentRefDiaria = payRef
            ..paymentMethodDiaria = 'mp_link'
            ..diariaPaidAt = null
            ..isSynced = false;
          await r.save();
          try {
            await pb
                .collection('reservations')
                .update(
                  r.id,
                  body: {
                    'daily_rate_cents': r.dailyRateCents,
                    'nights': nights,
                    'payment_ref_diaria': payRef,
                    'payment_method_diaria': 'mp_link',
                  },
                );
          } catch (_) {}
          if (!mounted) return;
          final outcome = await showPixQrDialog(
            context,
            order: res.order,
            title: 'Diária · ${r.guestName}',
            pollOrder: api.getOrder,
          );
          if (outcome == PixQrOutcome.paid) {
            final paidAt = DateTime.now().toUtc();
            r
              ..diariaPaidAt = paidAt
              ..isSynced = false;
            await r.save();
            try {
              await pb
                  .collection('reservations')
                  .update(
                    r.id,
                    body: {'diaria_paid_at': paidAt.toIso8601String()},
                  );
            } catch (_) {}
            if (!mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('PIX confirmado — diária quitada · $payRef'),
              ),
            );
          } else {
            if (!mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('PIX pendente — aguardando pagamento · $payRef'),
              ),
            );
          }
          return;
        }
      } else {
        payMethod = method;
      }

      final paidAt = DateTime.now().toUtc();
      // Offline-first: o Hive local é a fonte da verdade do daily_close
      // (RES-01) — a cobrança existe mesmo sem rede; o outbox sincroniza.
      r
        ..dailyRateCents = (rateReais * 100).round()
        ..nights = nights
        ..paymentRefDiaria = payRef
        ..paymentMethodDiaria = payMethod
        ..diariaPaidAt = paidAt
        ..isSynced = false;
      await r.save();
      // Fast path online: reflete imediatamente no PB/hub; falha de rede
      // não desfaz a cobrança — o sync reenvia pela fila.
      try {
        await pb
            .collection('reservations')
            .update(
              r.id,
              body: {
                'daily_rate_cents': r.dailyRateCents,
                'nights': nights,
                'payment_ref_diaria': payRef,
                'payment_method_diaria': payMethod,
                'diaria_paid_at': paidAt.toUtc().toIso8601String(),
              },
            );
      } catch (_) {}
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            payRef != null
                ? 'Diária cobrada · $payRef'
                : 'Diária registrada como $payMethod.',
          ),
        ),
      );
    } on PayApiUnavailable {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Pay-api offline — registre como dinheiro/PIX manual.'),
        ),
      );
    } on PayApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Cobrança recusada (${e.statusCode}).')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Falha ao registrar diária: $e')));
    }
  }

  void _showCheckOutDialog(PlaceProvider provider, Reservation r) {
    final ent = context.read<EnterpriseProvider>();
    String? methodRef;
    String amountText = '';
    bool courtesy = false;
    bool busy = false;

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          backgroundColor: JalapaoTheme.background,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'CHECK-OUT + RECIBO',
                    style: Theme.of(context).textTheme.displayMedium
                        ?.copyWith(color: JalapaoTheme.secondaryDeep),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${r.guestName} · ${peopleCount(r.paxQty)}'
                    '${r.tableLabel != null ? ' · ${r.tableLabel}' : ''}',
                    style: const TextStyle(
                      fontSize: 14,
                      color: JalapaoTheme.textMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final e in EnterpriseProvider.paymentMethods.entries)
                        ChoiceChip(
                          label: Text(e.value),
                          selected: !courtesy && methodRef == e.key,
                          onSelected: courtesy
                              ? null
                              : (_) => setDialogState(() => methodRef = e.key),
                        ),
                      ChoiceChip(
                        label: const Text('Cortesia'),
                        avatar: const Icon(Icons.card_giftcard, size: 18),
                        selected: courtesy,
                        onSelected: (_) => setDialogState(() {
                          courtesy = !courtesy;
                          if (courtesy) methodRef = null;
                        }),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    enabled: !courtesy,
                    decoration: const InputDecoration(
                      labelText: 'Valor recebido (R\$)',
                      prefixIcon: Icon(Icons.payments_outlined),
                      hintText: 'Ex: 120,00',
                    ),
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    onChanged: (v) => amountText = v,
                  ),
                  const SizedBox(height: 10),
                  const StatusPill(
                    label: 'Documento operacional — sem valor fiscal',
                    color: JalapaoTheme.textMuted,
                    icon: Icons.receipt_long,
                  ),
                  const SizedBox(height: 22),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: busy ? null : () => Navigator.pop(ctx),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                            side: const BorderSide(
                              color: JalapaoTheme.outline,
                              width: 1.5,
                            ),
                            foregroundColor: JalapaoTheme.textMuted,
                          ),
                          child: const Text('CANCELAR'),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        flex: 2,
                        child: SizedBox(
                          height: 56,
                          child: ElevatedButton.icon(
                            onPressed:
                                busy ||
                                    (!courtesy &&
                                        (methodRef == null ||
                                            _parseCents(amountText) == null))
                                ? null
                                : () async {
                                    setDialogState(() => busy = true);
                                    HapticFeedback.mediumImpact();
                                    try {
                                      final receipt = await ent
                                          .checkOutAndIssueReceipt(
                                            places: provider,
                                            reservation: r,
                                            place: _selectedPlace!,
                                            methodRef: methodRef,
                                            amountCents: _parseCents(
                                              amountText,
                                            ),
                                            courtesy: courtesy,
                                            sessionId:
                                                provider.activeSessionPlaceId,
                                            deviceId: provider.tabletId.isEmpty
                                                ? null
                                                : provider.tabletId,
                                          );
                                      if (!ctx.mounted) return;
                                      Navigator.pop(ctx);
                                      _showReceiptSnack(
                                        provider,
                                        ent,
                                        r,
                                        receipt,
                                      );
                                    } catch (e) {
                                      if (!ctx.mounted) return;
                                      setDialogState(() => busy = false);
                                      ScaffoldMessenger.of(ctx).showSnackBar(
                                        SnackBar(
                                          content: Text('Falha: $e'),
                                          backgroundColor: JalapaoTheme.error,
                                        ),
                                      );
                                    }
                                  },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: JalapaoTheme.secondaryDeep,
                              foregroundColor: JalapaoTheme.onPrimary,
                            ),
                            icon: const Icon(Icons.logout, size: 20),
                            label: Text(
                              courtesy ? 'SAÍDA + RECIBO' : 'COBRAR E SAIR',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  static int? _parseCents(String v) {
    final t = v.trim().replaceAll(RegExp(r'[R$\s]'), '');
    if (t.isEmpty) return null;
    final cents = (double.tryParse(t.replaceAll(',', '.')) ?? -1) * 100;
    final rounded = cents.round();
    return rounded >= 0 ? rounded : null;
  }

  void _showReceiptSnack(
    PlaceProvider provider,
    EnterpriseProvider ent,
    Reservation r,
    EnterpriseReceipt receipt,
  ) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Check-out de ${r.guestName} — recibo ${receipt.receiptNumber}',
        ),
        duration: const Duration(seconds: 6),
        action: SnackBarAction(
          label: 'DESFAZER',
          onPressed: () async {
            await provider.undoCheckOut(r.id);
            await ent.voidReceipt(
              receipt.id,
              reason: 'check-out desfeito pelo operador',
              refund: true,
            );
          },
        ),
      ),
    );
  }

  // ── Fechamento diário (RES-01, GH-88) ─────────────────
  /// `close.compute/diverge/attest/reopen` derivados das collections locais
  /// (input_mode=legacy). Attest exige dia encerrado + papel gerente.
  void _showDailyCloseDialog(PlaceProvider provider) {
    final place = _selectedPlace;
    if (place == null) return;
    final ent = context.read<EnterpriseProvider>();
    final auth = context.read<AuthService>();
    var closeDate = _selectedDate;
    DailyClose? close = ent.currentClose(place.id, closeDate);
    String dvgKind = 'cash_total';
    String dvgObserved = '';
    String dvgNote = '';
    String busyOp = '';
    // Rascunho salvo fica desatualizado a cada check-out/recibo: sem
    // recomputar ao abrir, os totais contradiziam a lista de recibos ao
    // vivo logo abaixo (visto no T835) e a divergência era declarada
    // contra números velhos. Atestado permanece congelado.
    var refreshedDraft = false;

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          Future<void> run(String op, Future<DailyClose> Function() fn) async {
            setDialogState(() => busyOp = op);
            try {
              close = await fn();
            } catch (e) {
              if (ctx.mounted) {
                ScaffoldMessenger.of(ctx).showSnackBar(
                  SnackBar(
                    content: Text('$e'),
                    backgroundColor: JalapaoTheme.error,
                  ),
                );
              }
            } finally {
              if (ctx.mounted) setDialogState(() => busyOp = '');
            }
          }

          if (!refreshedDraft && close?.state == 'computed') {
            refreshedDraft = true;
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (ctx.mounted && busyOp.isEmpty) {
                run('compute', () => ent.computeClose(place.id, closeDate));
              }
            });
          }

          final totals = close?.totals;
          final findings = close?.findings ?? const [];
          final divergences = close?.divergences ?? const [];
          // Dia ainda não encerrado em Brasília (hoje ou futuro).
          final isPast =
              civilDayKey(closeDate).compareTo(brtDayKey(DateTime.now())) >= 0;
          final canAttest =
              close?.state == 'computed' &&
              !isPast &&
              !close!.hasFailFinding &&
              auth.isLoggedIn;

          return Dialog(
            backgroundColor: JalapaoTheme.background,
            insetPadding: const EdgeInsets.all(20),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(24),
              side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640, maxHeight: 620),
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'FECHAMENTO DO DIA — ${place.name.toUpperCase()}',
                            style: Theme.of(context).textTheme.titleLarge
                                ?.copyWith(
                                  color: JalapaoTheme.primaryDeep,
                                  fontWeight: FontWeight.w700,
                                ),
                          ),
                        ),
                        if (close != null)
                          StatusPill(
                            label:
                                'revisão ${close!.revision} · '
                                '${close!.state == 'attested'
                                    ? 'atestado'
                                    : close!.state == 'computed'
                                    ? 'calculado'
                                    : close!.state}',
                            color: close!.state == 'attested'
                                ? JalapaoTheme.ok
                                : JalapaoTheme.warn,
                          ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: SizedBox(
                            height: 48,
                            child: OutlinedButton.icon(
                              onPressed: () async {
                                final picked = await showDatePicker(
                                  context: ctx,
                                  initialDate: closeDate,
                                  // Limites em datas civis BRT: com o
                                  // aparelho em outro fuso, initialDate
                                  // (hoje BRT) poderia passar de lastDate.
                                  firstDate: brtToday().subtract(
                                    const Duration(days: 90),
                                  ),
                                  lastDate: brtToday(),
                                );
                                if (picked != null) {
                                  setDialogState(() {
                                    closeDate = picked;
                                    close = ent.currentClose(
                                      place.id,
                                      closeDate,
                                    );
                                    refreshedDraft = false;
                                  });
                                }
                              },
                              icon: const Icon(Icons.calendar_today, size: 18),
                              label: Text(
                                DateFormat('dd/MM/yyyy').format(closeDate),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontFeatures: JalapaoTheme.tabularFigures,
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: SizedBox(
                            height: 48,
                            child: ElevatedButton.icon(
                              onPressed: busyOp.isNotEmpty
                                  ? null
                                  : () => run(
                                      'compute',
                                      () =>
                                          ent.computeClose(place.id, closeDate),
                                    ),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: JalapaoTheme.primaryDeep,
                                foregroundColor: JalapaoTheme.onPrimary,
                              ),
                              icon: const Icon(
                                Icons.calculate_outlined,
                                size: 18,
                              ),
                              label: Text(
                                busyOp == 'compute'
                                    ? 'CALCULANDO…'
                                    : 'CALCULAR FECHAMENTO',
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (totals != null) ...[
                      const SizedBox(height: 16),
                      _closeTotals(totals),
                    ],
                    if (findings.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          for (final f in findings)
                            StatusPill(
                              label: '${f['kind']} — ${f['severity']}',
                              color: f['severity'] == 'fail'
                                  ? JalapaoTheme.error
                                  : f['severity'] == 'warn'
                                  ? JalapaoTheme.warn
                                  : JalapaoTheme.textMuted,
                            ),
                        ],
                      ),
                    ],
                    if (close != null) ...[
                      const SizedBox(height: 14),
                      _divergenceList(divergences),
                      if (close!.state == 'computed') ...[
                        const SizedBox(height: 10),
                        _divergenceForm(
                          kind: dvgKind,
                          onKind: (k) => setDialogState(() => dvgKind = k),
                          onObserved: (v) => dvgObserved = v,
                          onNote: (v) => dvgNote = v,
                          busy: busyOp.isNotEmpty,
                          onSubmit: () => run(
                            'dvg',
                            () => ent.declareDivergence(
                              closeRef: close!.closeRef,
                              kind: dvgKind,
                              observedQty:
                                  dvgKind == 'pax_total' ||
                                      dvgKind == 'unrecorded_entry'
                                  ? int.tryParse(dvgObserved.trim())
                                  : null,
                              observedCents:
                                  dvgKind == 'pax_total' ||
                                      dvgKind == 'unrecorded_entry'
                                  ? null
                                  : _parseCents(dvgObserved),
                              note: dvgNote,
                              recordedBy: auth.isLoggedIn
                                  ? auth.gestorName
                                  : 'operador',
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 16),
                      Row(
                        children: [
                          if (canAttest)
                            Expanded(
                              child: SizedBox(
                                height: 52,
                                child: ElevatedButton.icon(
                                  onPressed: busyOp.isNotEmpty
                                      ? null
                                      : () => run(
                                          'attest',
                                          () => ent.attestClose(
                                            closeRef: close!.closeRef,
                                            actorId:
                                                auth.gestorName ??
                                                'gestor-local',
                                          ),
                                        ),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: JalapaoTheme.ok,
                                    foregroundColor: JalapaoTheme.onPrimary,
                                  ),
                                  icon: const Icon(
                                    Icons.verified_outlined,
                                    size: 18,
                                  ),
                                  label: const Text('ATESTAR FECHAMENTO'),
                                ),
                              ),
                            ),
                          if (close!.state == 'attested' && auth.isLoggedIn)
                            Expanded(
                              child: SizedBox(
                                height: 52,
                                child: OutlinedButton.icon(
                                  onPressed: busyOp.isNotEmpty
                                      ? null
                                      : () => _promptReopen(ctx, (reason) {
                                          run(
                                            'reopen',
                                            () => ent.reopenClose(
                                              closeRef: close!.closeRef,
                                              trigger: 'declared_error',
                                              reason: reason,
                                              actorId:
                                                  auth.gestorName ??
                                                  'gestor-local',
                                            ),
                                          );
                                        }),
                                  icon: const Icon(Icons.lock_open, size: 18),
                                  label: const Text('REABRIR'),
                                ),
                              ),
                            ),
                          if (close!.state == 'computed' && !canAttest) ...[
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                isPast
                                    ? 'Atestar exige gestor logado.'
                                    : 'Atestar liberado após o dia encerrar.',
                                style: const TextStyle(
                                  fontSize: 14,
                                  color: JalapaoTheme.textMuted,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                    const SizedBox(height: 14),
                    _receiptList(provider, ent, place, closeDate),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _promptReopen(
    BuildContext ctx,
    void Function(String reason) onReason,
  ) async {
    String reason = '';
    final ok = await showDialog<bool>(
      context: ctx,
      builder: (dCtx) => AlertDialog(
        title: const Text('Reabrir fechamento?'),
        content: TextField(
          autofocus: true,
          decoration: const InputDecoration(labelText: 'Motivo (obrigatório)'),
          onChanged: (v) => reason = v,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dCtx, false),
            child: const Text('Cancelar'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dCtx, reason.trim().isNotEmpty),
            child: const Text('Reabrir'),
          ),
        ],
      ),
    );
    if (ok == true) onReason(reason.trim());
  }

  Widget _closeTotals(Map<String, dynamic> totals) {
    final visits = totals['visits'] as Map? ?? const {};
    final payments = totals['payments'] as Map? ?? const {};
    final receipts = totals['receipts'] as Map? ?? const {};
    final print_ = totals['print'] as Map? ?? const {};
    final byMethod = payments['by_method'] as Map? ?? const {};
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: JalapaoTheme.surfaceMuted,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: JalapaoTheme.outline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Entradas: ${visits['checkins'] ?? 0} '
            '(${peopleCount(visits['pax_entered'] ?? 0)}) · '
            'Saídas: ${visits['checkouts'] ?? 0} '
            '(${peopleCount(visits['pax_exited'] ?? 0)}) · '
            'Presentes: ${peopleCount(visits['pax_present'] ?? 0)} · '
            'Canceladas: ${visits['cancelled'] ?? 0}',
            style: const TextStyle(fontSize: 14),
          ),
          const SizedBox(height: 6),
          Text(
            'Recibos: ${receipts['issued'] ?? 0} emitidos · '
            '${receipts['voided'] ?? 0} anulados · '
            '${receipts['reprint_total'] ?? 0} reimpressões · '
            'Cortesias: ${payments['courtesy_count'] ?? 0} · '
            'Saídas sem cobrança: ${payments['unpaid_checkouts'] ?? 0}',
            style: const TextStyle(fontSize: 14),
          ),
          const SizedBox(height: 6),
          Text(
            'Recebido: R\$ ${_fmtCents(payments['total_settled_cents'])}'
            '${byMethod.entries.map((e) {
              final m = e.value as Map;
              return ' · ${EnterpriseProvider.paymentMethods[e.key] ?? e.key}: '
                  '${m['count']}× R\$ ${_fmtCents(m['cents'])}';
            }).join()}',
            style: const TextStyle(fontSize: 14),
          ),
          const SizedBox(height: 6),
          Text(
            'Impressão: ${print_['completed'] ?? 0} ok · '
            '${print_['failed'] ?? 0} falhas · '
            '${print_['pending_count'] ?? 0} pendentes',
            style: const TextStyle(fontSize: 14),
          ),
        ],
      ),
    );
  }

  static String _fmtCents(Object? cents) {
    final c = cents is int ? cents : 0;
    return '${(c ~/ 100).toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.')},${(c % 100).toString().padLeft(2, '0')}';
  }

  Widget _divergenceList(List<Map<String, dynamic>> divergences) {
    if (divergences.isEmpty) {
      return const Text(
        'Sem divergências declaradas.',
        style: TextStyle(fontSize: 14, color: JalapaoTheme.textMuted),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'DIVERGÊNCIAS',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
            color: JalapaoTheme.warn,
          ),
        ),
        const SizedBox(height: 6),
        for (final d in divergences)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Text(
              '• ${d['kind']}: '
              '${d['observed_cents'] != null ? 'R\$ ${_fmtCents(d['observed_cents'])}' : '${d['observed_qty'] ?? '-'}'}'
              '${d['expected_cents'] != null ? ' (derivado R\$ ${_fmtCents(d['expected_cents'])})' : ''}'
              ' — ${d['note']}',
              style: const TextStyle(fontSize: 14),
            ),
          ),
      ],
    );
  }

  Widget _divergenceForm({
    required String kind,
    required ValueChanged<String> onKind,
    required ValueChanged<String> onObserved,
    required ValueChanged<String> onNote,
    required bool busy,
    required VoidCallback onSubmit,
  }) {
    const kinds = {
      'cash_total': 'Caixa contado',
      'pax_total': 'Contagem física',
      'unrecorded_sale': 'Venda não registrada',
      'unrecorded_entry': 'Entrada não registrada',
      'offline_gap': 'Intervalo sem registro',
      'other': 'Outra',
    };
    final qty = kind == 'pax_total' || kind == 'unrecorded_entry';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<String>(
                initialValue: kind,
                decoration: const InputDecoration(labelText: 'Tipo'),
                items: [
                  for (final e in kinds.entries)
                    DropdownMenuItem(value: e.key, child: Text(e.value)),
                ],
                onChanged: (v) {
                  if (v != null) onKind(v);
                },
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: TextField(
                decoration: InputDecoration(
                  labelText: qty
                      ? 'Pessoas observadas'
                      : 'Valor observado (R\$)',
                ),
                keyboardType: TextInputType.number,
                onChanged: onObserved,
              ),
            ),
          ],
        ),
        TextField(
          decoration: const InputDecoration(labelText: 'Nota (obrigatória)'),
          onChanged: onNote,
        ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerRight,
          child: OutlinedButton(
            onPressed: busy ? null : onSubmit,
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(JalapaoTheme.minTouch, 44),
            ),
            child: const Text('DECLARAR DIVERGÊNCIA'),
          ),
        ),
      ],
    );
  }

  Widget _receiptList(
    PlaceProvider provider,
    EnterpriseProvider ent,
    Place place,
    DateTime date,
  ) {
    final receipts = ent.receiptsOfDay(place.id, date);
    if (receipts.isEmpty) {
      return const Text(
        'Sem recibos emitidos no dia.',
        style: TextStyle(fontSize: 14, color: JalapaoTheme.textMuted),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'RECIBOS DO DIA',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
            color: JalapaoTheme.primaryDeep,
          ),
        ),
        const SizedBox(height: 6),
        for (final r in receipts)
          Container(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: JalapaoTheme.surface,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: JalapaoTheme.outline),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${r.receiptNumber} · ${r.ticketLabel} · '
                        '${peopleCount(r.paxQty)}'
                        '${r.tableLabel != null ? ' · ${r.tableLabel}' : ''}',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        '${r.channel}${r.hasPayment ? ' · R\$ ${_fmtCents(r.paymentAmountCents)}' : ''} · ${r.state}',
                        style: TextStyle(
                          fontSize: 14,
                          color: r.state == 'voided'
                              ? JalapaoTheme.error
                              : JalapaoTheme.textMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                if (r.state == 'issued')
                  IconButton(
                    tooltip: 'Reimprimir',
                    icon: const Icon(Icons.print_outlined, size: 20),
                    onPressed: () => ent.reprintReceipt(r.id, place: place),
                  ),
              ],
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      body: SafeArea(
        child: Consumer<PlaceProvider>(
          builder: (context, provider, _) {
            // Só locais do fluxo de reservas: fervedouro e contador têm telas
            // próprias (HomeRouter) e não podem ser operados por aqui.
            final places = provider.approvedPlaces
                .where((p) => p.flow == PlaceFlow.reservation)
                .toList();

            if (_selectedPlace == null) {
              final sessionId = provider.activeSessionPlaceId;
              final sessionPlace = sessionId != null
                  ? provider.getPlace(sessionId)
                  : null;
              final target =
                  (sessionPlace != null &&
                      sessionPlace.status == 'active' &&
                      sessionPlace.flow == PlaceFlow.reservation)
                  ? sessionPlace
                  : (places.isNotEmpty ? places.first : null);
              if (target != null) {
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  if (mounted) setState(() => _selectedPlace = target);
                });
              }
            }

            final reservations = _selectedPlace != null
                ? provider.reservationsByPlace(
                    _selectedPlace!.id,
                    _selectedDate,
                  )
                : <Reservation>[];
            final onSite = _selectedPlace != null
                ? provider.onSiteByPlace(_selectedPlace!.id)
                : <Reservation>[];
            final stale = _selectedPlace != null
                ? provider.staleCheckIns(_selectedPlace!.id)
                : <Reservation>[];
            final occupancy = _selectedPlace != null
                ? provider.getReservationOccupancy(_selectedPlace!.id)
                : 0;
            final capacity = _selectedPlace?.capacityTotal ?? 0;

            return Column(
              children: [
                _buildHeader(provider, places, occupancy, capacity),
                PendingOutboxBanner(
                  pending: provider.pendingOutboxCount,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    provider.forceSync();
                  },
                ),
                // EVT-1: programação do dia da pousada/restaurante
                if (_selectedPlace != null)
                  TodayEventsBanner(placeId: _selectedPlace!.id),
                if (_selectedPlace != null)
                  FieldDirectiveBanner(
                    occupancy: occupancy,
                    capacity: capacity,
                  ),
                // Banner de check-ins que passaram da saída prevista, alvo ≥48dp
                if (stale.isNotEmpty)
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 8,
                    ),
                    decoration: const BoxDecoration(
                      color: JalapaoTheme.surfaceMuted,
                      border: Border(
                        bottom: BorderSide(
                          color: JalapaoTheme.warn,
                          width: 1.5,
                        ),
                      ),
                    ),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.schedule,
                          color: JalapaoTheme.warn,
                          size: 20,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            _selectedPlace!.type == 'pousada'
                                ? '${stale.length} hospedagem(ns) passaram do check-out previsto sem registro de saída.'
                                : '${stale.length} grupo(s) passaram da saída prevista sem check-out.',
                            style: const TextStyle(
                              fontSize: 14,
                              color: JalapaoTheme.warn,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        OutlinedButton(
                          onPressed: () {
                            provider.closeStaleCheckInsEstimated(
                              _selectedPlace!.id,
                            );
                            HapticFeedback.mediumImpact();
                          },
                          style: OutlinedButton.styleFrom(
                            foregroundColor: JalapaoTheme.warn,
                            side: const BorderSide(
                              color: JalapaoTheme.warn,
                              width: 2,
                            ),
                            minimumSize: const Size(JalapaoTheme.minTouch, 48),
                          ),
                          child: const Text('Encerrar (estimado)'),
                        ),
                      ],
                    ),
                  ),

                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Container(
                          decoration: const BoxDecoration(
                            border: Border(
                              right: BorderSide(
                                color: JalapaoTheme.outline,
                                width: 1.5,
                              ),
                            ),
                          ),
                          child: _buildReservationsColumn(
                            provider,
                            reservations,
                            onSiteCount: onSite.length,
                          ),
                        ),
                      ),
                      Expanded(
                        child: _buildOnSiteColumn(provider, onSite, occupancy),
                      ),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _buildHeader(
    PlaceProvider provider,
    List<Place> places,
    int occupancy,
    int capacity,
  ) {
    return Container(
      height: ScreenHeader.height,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: const BoxDecoration(
        color: JalapaoTheme.surface,
        border: Border(
          bottom: BorderSide(color: JalapaoTheme.outline, width: 1.5),
        ),
      ),
      child: Row(
        children: [
          HeaderActionButton(
            onPressed: () => _confirmChangeSession(context),
            icon: Icons.swap_horiz,
            label: 'Local',
            color: JalapaoTheme.primaryDeep,
            tooltip: 'Trocar local',
          ),
          const SizedBox(width: 6),
          if (places.isEmpty)
            const Text(
              'Nenhum local ativo',
              style: TextStyle(
                color: JalapaoTheme.textFaint,
                fontWeight: FontWeight.w600,
              ),
            )
          else
            // Flexível: em 1280 dp (tablet de campo) o nome encolhe com
            // reticências em vez de empurrar os botões para fora da tela.
            Flexible(
              child: PlaceSelectorButton(
                places: places,
                selected: _selectedPlace,
                maxWidth: 260,
                onSelected: (p) => setState(() => _selectedPlace = p),
              ),
            ),
          const SizedBox(width: 10),
          SizedBox(
            height: JalapaoTheme.minTouch,
            child: OutlinedButton.icon(
              onPressed: () async {
                final picked = await showDatePicker(
                  context: context,
                  initialDate: _selectedDate,
                  firstDate: DateTime.now().subtract(const Duration(days: 30)),
                  lastDate: DateTime.now().add(const Duration(days: 365)),
                );
                if (picked != null) {
                  setState(
                    () => _pickedDate = isBrtToday(picked) ? null : picked,
                  );
                }
              },
              icon: const Icon(Icons.calendar_today, size: 18),
              label: Text(
                isBrtToday(_selectedDate)
                    ? 'Hoje'
                    : DateFormat('dd/MM').format(_selectedDate),
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),
          // Chip de ocupação FORA da área rolável (campo 20607): dentro
          // dela, rolar para revelar Bilhete/Menu/Contas cortava o chip
          // à esquerda ("…/20 hóspedes") e o operador perdia a contagem
          // glanceable justamente ao abrir as ações. Estado não rola;
          // só ações rolam. O seletor de local (Flexible) cede a largura.
          if (_selectedPlace != null) ...[
            OccupancyGaugePill(
              key: const Key('header_occupancy_pill'),
              occupancy: occupancy,
              capacity: capacity,
              // Retrato/estreito: sem a unidade ("hóspedes") o chip fixo
              // cabe ao lado de Local/seletor/Hoje sem overflow; a
              // contagem + LIVRE/ATENÇÃO/LOTADO seguem inteiros e o
              // rótulo semântico mantém "Ocupação X de Y".
              unitLabel: MediaQuery.sizeOf(context).width < 900
                  ? null
                  : _unitLabel(_selectedPlace!.type).toLowerCase(),
            ),
            const SizedBox(width: 4),
          ],
          Expanded(
            // Gestor/Sync fixos fora da rolagem: o operador nunca deve
            // concluir que sumiram (campo 2026-12-18). As demais ações
            // rolam com indicador visual quando transbordam.
            child: HeaderActionsBar(
              scrollableActions: [
                if (_selectedPlace != null) ...[
                  // Venda avulsa de bilhete em qualquer local (2026-12-14).
                  SalesActionButtons(
                    place: _selectedPlace!,
                    showComanda: false,
                  ),
                  // GRAFO-PAY5: aresta de consumo — o operador de
                  // restaurante/pousada vende pelo catálogo (menu_items)
                  // sem sair do fluxo de reservas.
                  HeaderActionButton(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => MenuComandaScreen(
                          placeId: _selectedPlace!.id,
                          placeName: _selectedPlace!.name,
                        ),
                      ),
                    ),
                    icon: Icons.restaurant_menu,
                    label: 'Menu',
                    color: JalapaoTheme.secondaryDeep,
                    tooltip: 'Comanda / consumo',
                  ),
                  const SizedBox(width: 4),
                  // FOL-01: conta unificada da estadia (folio) +
                  // cozinha — lançamento/extrato offline por seleção.
                  HeaderActionButton(
                    key: const Key('folio_open_screen'),
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (routeContext) => FolioScreen(
                          operator: FolioOperator.fromContext(
                            routeContext,
                            placeId: _selectedPlace!.id,
                          ),
                          placeId: _selectedPlace!.id,
                          placeName: _selectedPlace!.name,
                        ),
                      ),
                    ),
                    icon: Icons.account_balance_wallet_outlined,
                    label: 'Contas',
                    color: JalapaoTheme.primaryDeep,
                    tooltip: 'Contas da estadia e cozinha',
                  ),
                  const SizedBox(width: 4),
                  // RES-01: fechamento diário + conciliação
                  HeaderActionButton(
                    onPressed: () => _showDailyCloseDialog(provider),
                    icon: Icons.point_of_sale,
                    label: 'Caixa',
                    color: JalapaoTheme.primaryDeep,
                    tooltip: 'Fechamento diário',
                  ),
                  // Histórico de fechamentos: ver, imprimir e compartilhar.
                  HeaderActionButton(
                    onPressed: () {
                      final place = _selectedPlace;
                      if (place == null) return;
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => DailyCloseHistoryScreen(place: place),
                        ),
                      );
                    },
                    icon: Icons.history_edu,
                    label: 'Hist.',
                    color: JalapaoTheme.primaryDeep,
                    tooltip: 'Histórico de fechamentos',
                  ),
                ],
              ],
              pinnedActions: [
                Consumer<AuthService>(
                  builder: (context, authService, _) => HeaderActionButton(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const GestorLoginScreen(),
                      ),
                    ),
                    icon: Icons.admin_panel_settings,
                    label: 'Gestor',
                    color: authService.isLoggedIn
                        ? JalapaoTheme.ok
                        : JalapaoTheme.textMuted,
                    tooltip: 'Gestor',
                  ),
                ),
                const SizedBox(width: 4),
                const PlaceSyncBadge(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmCancelReservation(
    PlaceProvider provider,
    Reservation reservation,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: JalapaoTheme.background,
        title: const Text('Cancelar reserva?'),
        content: Text(
          '${reservation.guestName} · ${peopleCount(reservation.paxQty)}\n\n'
          'A reserva sairá da lista de check-in.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Voltar'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            style: FilledButton.styleFrom(
              backgroundColor: JalapaoTheme.danger,
              foregroundColor: JalapaoTheme.onPrimary,
            ),
            child: const Text('Cancelar reserva'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      await provider.cancelReservation(reservation.id);
    }
  }

  Widget _buildReservationsColumn(
    PlaceProvider provider,
    List<Reservation> reservations, {
    int onSiteCount = 0,
  }) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 10),
          child: Row(
            children: [
              const Icon(
                Icons.event_note,
                color: JalapaoTheme.primaryDeep,
                size: 20,
              ),
              const SizedBox(width: 8),
              // Título flexível: em retrato a coluna tem ~358dp e
              // título+data+pill transbordavam 78px (pré-existente,
              // achado pelo teste do chip 20607). Ellipsis no título,
              // pill de contagem sempre inteiro.
              Expanded(
                child: Text.rich(
                  TextSpan(
                    children: [
                      const TextSpan(
                        text: 'RESERVAS',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          color: JalapaoTheme.primaryDeep,
                          letterSpacing: 1.0,
                        ),
                      ),
                      TextSpan(
                        text:
                            ' ${isBrtToday(_selectedDate) ? '(Hoje)' : DateFormat('dd/MM').format(_selectedDate)}',
                        style: const TextStyle(
                          fontSize: 14,
                          color: JalapaoTheme.textMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 6),
              StatusPill(
                label: reservations.length == 1
                    ? '1 agendada'
                    : '${reservations.length} agendadas',
                color: JalapaoTheme.primaryDeep,
              ),
            ],
          ),
        ),

        Expanded(
          child: reservations.isEmpty
              ? FieldEmptyState(
                  icon: Icons.event_available,
                  title: 'Sem reservas agendadas',
                  subtitle: onSiteCount == 0
                      ? 'Nenhuma reserva agendada para este dia.'
                      : 'Nenhuma reserva agendada para este dia. '
                            '${onSiteCount == 1 ? '1 grupo está' : '$onSiteCount grupos estão'} '
                            'no local — veja a coluna "No local".',
                  color: JalapaoTheme.primaryDeep,
                )
              : ValueListenableBuilder<DateTime>(
                  valueListenable: _clock,
                  builder: (context, now, _) {
                    int highlightIndex = -1;
                    for (int i = 0; i < reservations.length; i++) {
                      if (reservations[i].scheduledTime.isAfter(
                        now.subtract(const Duration(minutes: 30)),
                      )) {
                        highlightIndex = i;
                        break;
                      }
                    }
                    return ListView.builder(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                      itemCount: reservations.length,
                      itemBuilder: (context, i) => _ReservationCard(
                        reservation: reservations[i],
                        now: now,
                        isNext: i == highlightIndex,
                        onCancel: () {
                          HapticFeedback.selectionClick();
                          _confirmCancelReservation(provider, reservations[i]);
                        },
                        onCheckIn: () {
                          HapticFeedback.lightImpact();
                          provider.checkIn(reservations[i].id);
                        },
                      ),
                    );
                  },
                ),
        ),

        // Botões na base — preserva exatamente secondaryDeep/onPrimary >=48dp p/ field_controls_test
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          child: Column(
            children: [
              SizedBox(
                width: double.infinity,
                height: 54,
                child: ElevatedButton.icon(
                  onPressed: _selectedPlace != null
                      ? () => _showQuickEntryDialog(provider)
                      : null,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: JalapaoTheme.secondaryDeep,
                    foregroundColor: JalapaoTheme.onPrimary,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  icon: const Icon(Icons.bolt, size: 20),
                  label: const Text(
                    'ENTRADA RÁPIDA',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: OutlinedButton.icon(
                  onPressed: _selectedPlace != null
                      ? () => _showAddReservationDialog(provider)
                      : null,
                  style: OutlinedButton.styleFrom(
                    side: const BorderSide(
                      color: JalapaoTheme.primaryDeep,
                      width: 2,
                    ),
                    foregroundColor: JalapaoTheme.primaryDeep,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  icon: const Icon(Icons.calendar_month, size: 20),
                  label: const Text(
                    'NOVA RESERVA COM HORÁRIO',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildOnSiteColumn(
    PlaceProvider provider,
    List<Reservation> onSite,
    int occupancy,
  ) {
    return Container(
      color: JalapaoTheme.secondary.withValues(alpha: 0.06),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 10),
            child: Row(
              children: [
                const Icon(
                  Icons.people,
                  color: JalapaoTheme.secondaryDeep,
                  size: 20,
                ),
                const SizedBox(width: 8),
                const Text(
                  'NO LOCAL',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: JalapaoTheme.secondaryDeep,
                    letterSpacing: 1.0,
                  ),
                ),
                const Spacer(),
                StatusPill(
                  label:
                      '$occupancy ${_unitLabel(_selectedPlace?.type ?? '').toLowerCase()}',
                  color: JalapaoTheme.secondaryDeep,
                ),
              ],
            ),
          ),
          Expanded(
            child: onSite.isEmpty
                ? const FieldEmptyState(
                    icon: Icons.event_available,
                    title: 'Ninguém no Local',
                    subtitle: 'Aguardando check-ins ou entrada rápida.',
                    color: JalapaoTheme.secondaryDeep,
                  )
                : ListView.builder(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                    itemCount: onSite.length,
                    itemBuilder: (context, i) => _OnSiteCard(
                      reservation: onSite[i],
                      clock: _clock,
                      onCheckOut: () {
                        HapticFeedback.mediumImpact();
                        _showCheckOutDialog(provider, onSite[i]);
                      },
                      onChargeDaily: () => _showChargeDailyDialog(onSite[i]),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _ReservationCard extends StatelessWidget {
  const _ReservationCard({
    required this.reservation,
    required this.now,
    required this.isNext,
    required this.onCancel,
    required this.onCheckIn,
  });

  final Reservation reservation;
  final DateTime now;
  final bool isNext;
  final VoidCallback onCancel;
  final VoidCallback onCheckIn;

  @override
  Widget build(BuildContext context) {
    final isLate = reservation.scheduledTime.isBefore(now);
    final minutesDiff = reservation.scheduledTime
        .difference(now)
        .inMinutes
        .abs();

    final Color timeColor;
    final IconData timeIcon;
    final String punctualityLabel;
    if (isLate) {
      timeColor = JalapaoTheme.danger;
      timeIcon = Icons.error;
      punctualityLabel = 'atrasado $minutesDiff min';
    } else if (minutesDiff <= 15) {
      timeColor = JalapaoTheme.warn;
      timeIcon = Icons.warning_amber_rounded;
      punctualityLabel = 'chega em $minutesDiff min';
    } else {
      timeColor = JalapaoTheme.ok;
      timeIcon = Icons.schedule;
      punctualityLabel = 'NO HORÁRIO';
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: JalapaoTheme.cardQueue,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isNext
              ? JalapaoTheme.secondaryDeep
              : (isLate ? JalapaoTheme.danger : JalapaoTheme.outline),
          width: isNext ? 2.5 : (isLate ? 2 : 1.5),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: JalapaoTheme.surface,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: timeColor, width: 1.5),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(timeIcon, size: 16, color: timeColor),
                    const SizedBox(width: 4),
                    Text(
                      brtHm(reservation.scheduledTime),
                      style: TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w700,
                        color: timeColor,
                        fontFeatures: JalapaoTheme.tabularFigures,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        reservation.guestName,
                        softWrap: false,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          color: JalapaoTheme.textPrimary,
                        ),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      reservation.contactPhone != null
                          ? '$punctualityLabel · ${reservation.contactPhone}'
                          : punctualityLabel,
                      style: TextStyle(
                        fontSize: 14,
                        color: isLate
                            ? JalapaoTheme.danger
                            : JalapaoTheme.textMuted,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    peopleCount(reservation.paxQty),
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: JalapaoTheme.textPrimary,
                      fontFeatures: JalapaoTheme.tabularFigures,
                    ),
                  ),
                  if (isNext) ...[
                    const SizedBox(height: 2),
                    const StatusPill(
                      label: 'PRÓXIMO',
                      color: JalapaoTheme.secondaryDeep,
                      solid: true,
                    ),
                  ],
                ],
              ),
            ],
          ),
          if (reservation.notes != null && reservation.notes!.isNotEmpty) ...[
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: JalapaoTheme.surface.withValues(alpha: 0.7),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                reservation.notes!,
                style: const TextStyle(
                  fontSize: 14,
                  color: JalapaoTheme.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: 52,
            child: ElevatedButton.icon(
              onPressed: onCheckIn,
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.ok,
                foregroundColor: JalapaoTheme.onPrimary,
              ),
              icon: const Icon(Icons.login, size: 18),
              label: const Text(
                'CHECK-IN',
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
              ),
            ),
          ),
          const SizedBox(height: 2),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(
              onPressed: onCancel,
              style: TextButton.styleFrom(
                minimumSize: const Size(
                  JalapaoTheme.minTouch,
                  JalapaoTheme.minTouch,
                ),
                foregroundColor: JalapaoTheme.danger,
              ),
              icon: const Icon(Icons.close, size: 18),
              label: const Text(
                'Cancelar reserva',
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _OnSiteCard extends StatelessWidget {
  const _OnSiteCard({
    required this.reservation,
    required this.clock,
    required this.onCheckOut,
    this.onChargeDaily,
  });

  final Reservation reservation;
  final ValueListenable<DateTime> clock;
  final VoidCallback onCheckOut;
  final VoidCallback? onChargeDaily;

  @override
  Widget build(BuildContext context) {
    final checkInTime = reservation.arrivalTime ?? reservation.scheduledTime;

    return ValueListenableBuilder<DateTime>(
      valueListenable: clock,
      builder: (context, now, _) {
        final elapsed = now.difference(checkInTime);
        final isLongStay = elapsed.inHours >= 3;
        final elapsedText = elapsed.inHours > 0
            ? '${elapsed.inHours}h ${elapsed.inMinutes % 60}min'
            : '${elapsed.inMinutes}min';

        return Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: JalapaoTheme.cardWater,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: isLongStay
                  ? JalapaoTheme.warn
                  : JalapaoTheme.secondaryDeep,
              width: isLongStay ? 2.5 : 1.5,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                alignment: Alignment.centerLeft,
                                child: Text(
                                  reservation.guestName,
                                  softWrap: false,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                    color: JalapaoTheme.textPrimary,
                                  ),
                                ),
                              ),
                            ),
                            if (isLongStay) ...[
                              const SizedBox(width: 8),
                              const StatusPill(
                                label: '>3h NO LOCAL',
                                color: JalapaoTheme.warn,
                                icon: Icons.schedule,
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${reservation.channel == 'walk_in' ? 'Entrada rápida' : 'Reserva'}: ${brtHm(reservation.scheduledTime)} · Entrada: ${brtHm(checkInTime)}'
                          '${reservation.tableLabel != null ? ' · ${reservation.tableLabel}' : ''}',
                          style: const TextStyle(
                            fontSize: 14,
                            color: JalapaoTheme.textMuted,
                            fontWeight: FontWeight.w600,
                            fontFeatures: JalapaoTheme.tabularFigures,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        peopleCount(reservation.paxQty),
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                          color: JalapaoTheme.textPrimary,
                          fontFeatures: JalapaoTheme.tabularFigures,
                        ),
                      ),
                      Text(
                        elapsedText,
                        style: TextStyle(
                          fontSize: 14,
                          color: isLongStay
                              ? JalapaoTheme.warn
                              : JalapaoTheme.secondaryDeep,
                          fontWeight: FontWeight.w700,
                          fontFeatures: JalapaoTheme.tabularFigures,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              if (onChargeDaily != null) ...[
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  height: 44,
                  child: OutlinedButton.icon(
                    onPressed: onChargeDaily,
                    icon: const Icon(Icons.bedroom_parent_outlined, size: 18),
                    label: const Text(
                      'COBRAR DIÁRIA',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: JalapaoTheme.secondaryDeep,
                      side: const BorderSide(color: JalapaoTheme.secondaryDeep),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              // CHECK-OUT em secondaryDeep — diferenciação imediata do CHECK-IN verde à esquerda
              SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton.icon(
                  onPressed: onCheckOut,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: JalapaoTheme.secondaryDeep,
                    foregroundColor: JalapaoTheme.onPrimary,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  icon: const Icon(Icons.logout, size: 20),
                  label: const Text(
                    'CHECK-OUT',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/place.dart';
import '../models/reservation.dart';
import '../providers/place_provider.dart';
import '../services/auth_service.dart';
import '../theme/jalapao_theme.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/pax_selector.dart';
import '../widgets/screen_header.dart';
import 'gestor_login_screen.dart';

class PlaceReservationScreen extends StatefulWidget {
  const PlaceReservationScreen({super.key});

  @override
  State<PlaceReservationScreen> createState() => _PlaceReservationScreenState();
}

class _PlaceReservationScreenState extends State<PlaceReservationScreen> {
  Place? _selectedPlace;
  DateTime _selectedDate = DateTime.now();

  /// Ticker de 30s isolado — evita rebuild completo da tela a cada tick.
  final ValueNotifier<DateTime> _clock = ValueNotifier<DateTime>(
    DateTime.now(),
  );
  Timer? _tickTimer;

  int _anonCounter = 1;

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
        return 'Banhistas';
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
    final groupNameCtrl = TextEditingController();
    final originCityCtrl = TextEditingController();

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
                  TextField(
                    controller: groupNameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Nome do grupo (opcional)',
                      hintText: 'Ex: Grupo Ipê',
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: originCityCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Cidade de origem (opcional)',
                      hintText: 'Ex: Palmas, Brasília...',
                    ),
                  ),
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
                                      groupName: groupNameCtrl.text,
                                      originCity: originCityCtrl.text,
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
    ).then((_) {
      groupNameCtrl.dispose();
      originCityCtrl.dispose();
    });
  }

  // ── Nova Reserva Dialog ───────────────────────────────
  void _showAddReservationDialog(PlaceProvider provider) {
    if (_selectedPlace == null) return;

    final guestNameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final notesCtrl = TextEditingController();
    final originCityCtrl = TextEditingController();
    int paxCount = 1;
    bool isAnonymous = true;
    DateTime scheduledDate = _selectedDate;
    TimeOfDay scheduledTime = TimeOfDay.now();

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
                      fontSize: 13,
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
                          controller: guestNameCtrl,
                          enabled: !isAnonymous,
                          decoration: const InputDecoration(
                            labelText: 'Nome do responsável',
                            prefixIcon: Icon(Icons.person_outline),
                          ),
                          onChanged: (_) => setDialogState(() {}),
                        ),
                      ),
                      const SizedBox(width: 10),
                      SizedBox(
                        height: 56,
                        child: ElevatedButton(
                          onPressed: () {
                            setDialogState(() {
                              isAnonymous = !isAnonymous;
                              if (isAnonymous) {
                                guestNameCtrl.text = '';
                              }
                            });
                          },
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
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          child: const Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.person, size: 20),
                              Text(
                                'Anônimo',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: phoneCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Telefone (opcional)',
                      prefixIcon: Icon(Icons.phone_outlined),
                    ),
                    keyboardType: TextInputType.phone,
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: notesCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Observações (opcional)',
                      prefixIcon: Icon(Icons.note_outlined),
                    ),
                    maxLines: 2,
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: originCityCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Cidade de origem (opcional)',
                      prefixIcon: Icon(Icons.location_city_outlined),
                      hintText: 'Ex: Palmas, Brasília...',
                    ),
                  ),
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
                                ? () {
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
                                            guestNameCtrl.text.isEmpty)
                                        ? 'Grupo #${_anonCounter++}'
                                        : guestNameCtrl.text;
                                    provider.addReservation(
                                      placeId: _selectedPlace!.id,
                                      paxQty: paxCount,
                                      guestName: name,
                                      scheduledTime: dt,
                                      contactPhone: phoneCtrl.text.isEmpty
                                          ? null
                                          : phoneCtrl.text,
                                      notes: notesCtrl.text.isEmpty
                                          ? null
                                          : notesCtrl.text,
                                      originCity: originCityCtrl.text.isEmpty
                                          ? null
                                          : originCityCtrl.text,
                                    );
                                    Navigator.pop(ctx);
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
    ).then((_) {
      guestNameCtrl.dispose();
      phoneCtrl.dispose();
      notesCtrl.dispose();
      originCityCtrl.dispose();
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      body: SafeArea(
        child: Consumer<PlaceProvider>(
          builder: (context, provider, _) {
            final places = provider.approvedPlaces;

            if (_selectedPlace == null) {
              final sessionId = provider.activeSessionPlaceId;
              final sessionPlace = sessionId != null
                  ? provider.getPlace(sessionId)
                  : null;
              final target =
                  (sessionPlace != null && sessionPlace.status == 'active')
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
                _buildHeader(places, occupancy, capacity),
                if (_selectedPlace != null)
                  FieldDirectiveBanner(
                    occupancy: occupancy,
                    capacity: capacity,
                  ),
                // Banner de check-ins obsoletos (>4h) com alvo ≥48dp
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
                            '${stale.length} grupo(s) no local há mais de 4h sem check-out.',
                            style: const TextStyle(
                              fontSize: 13,
                              color: JalapaoTheme.warn,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        OutlinedButton(
                          onPressed: () {
                            for (final r in stale) {
                              provider.checkOut(r.id, isEstimated: true);
                            }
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

  Widget _buildHeader(List<Place> places, int occupancy, int capacity) {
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
          IconButton(
            onPressed: () => _confirmChangeSession(context),
            icon: const Icon(Icons.swap_horiz, color: JalapaoTheme.primaryDeep),
            iconSize: 26,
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
            PlaceSelectorButton(
              places: places,
              selected: _selectedPlace,
              maxWidth: 340,
              onSelected: (p) => setState(() => _selectedPlace = p),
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
                if (picked != null) setState(() => _selectedDate = picked);
              },
              icon: const Icon(Icons.calendar_today, size: 18),
              label: Text(
                DateUtils.isSameDay(_selectedDate, DateTime.now())
                    ? 'Hoje'
                    : DateFormat('dd/MM').format(_selectedDate),
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
            ),
          ),
          const Spacer(),
          if (_selectedPlace != null)
            OccupancyGaugePill(
              occupancy: occupancy,
              capacity: capacity,
              unitLabel: _unitLabel(_selectedPlace!.type).toLowerCase(),
            ),
          const SizedBox(width: 8),
          Consumer<AuthService>(
            builder: (context, authService, _) => IconButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const GestorLoginScreen()),
              ),
              icon: Icon(
                Icons.admin_panel_settings,
                color: authService.isLoggedIn
                    ? JalapaoTheme.ok
                    : JalapaoTheme.textMuted,
              ),
              tooltip: 'Gestor',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildReservationsColumn(
    PlaceProvider provider,
    List<Reservation> reservations,
  ) {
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
              const Text(
                'RESERVAS',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: JalapaoTheme.primaryDeep,
                  letterSpacing: 1.0,
                ),
              ),
              const SizedBox(width: 6),
              Text(
                DateUtils.isSameDay(_selectedDate, DateTime.now())
                    ? '(Hoje)'
                    : DateFormat('dd/MM').format(_selectedDate),
                style: const TextStyle(
                  fontSize: 13,
                  color: JalapaoTheme.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const Spacer(),
              StatusPill(
                label: '${reservations.length} agendadas',
                color: JalapaoTheme.primaryDeep,
              ),
            ],
          ),
        ),

        Expanded(
          child: reservations.isEmpty
              ? const FieldEmptyState(
                  icon: Icons.event_available,
                  title: 'Sem Reservas',
                  subtitle: 'Nenhuma reserva agendada para este dia.',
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
                          provider.cancelReservation(reservations[i].id);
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
                      onCheckOut: () async {
                        final r = onSite[i];
                        HapticFeedback.mediumImpact();
                        await provider.checkOut(r.id);
                        if (!context.mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              'Check-out de ${r.guestName} registrado',
                            ),
                            duration: const Duration(seconds: 5),
                            action: SnackBarAction(
                              label: 'DESFAZER',
                              onPressed: () => provider.undoCheckOut(r.id),
                            ),
                          ),
                        );
                      },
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
      punctualityLabel = 'ATRASO ${minutesDiff}m';
    } else if (minutesDiff <= 15) {
      timeColor = JalapaoTheme.warn;
      timeIcon = Icons.warning_amber_rounded;
      punctualityLabel = 'EM ${minutesDiff}m';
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
                      DateFormat('HH:mm').format(reservation.scheduledTime),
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
                    Text(
                      reservation.guestName,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: JalapaoTheme.textPrimary,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      reservation.contactPhone != null
                          ? '$punctualityLabel · ${reservation.contactPhone}'
                          : punctualityLabel,
                      style: TextStyle(
                        fontSize: 12,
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
                    '${reservation.paxQty} PAX',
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
                  fontSize: 12,
                  color: JalapaoTheme.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 48,
                  child: OutlinedButton.icon(
                    onPressed: onCancel,
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(
                        color: JalapaoTheme.danger,
                        width: 1.5,
                      ),
                      foregroundColor: JalapaoTheme.danger,
                    ),
                    icon: const Icon(Icons.close, size: 18),
                    label: const Text(
                      'Cancelar',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                flex: 2,
                child: SizedBox(
                  height: 48,
                  child: ElevatedButton.icon(
                    onPressed: onCheckIn,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: JalapaoTheme.ok,
                      foregroundColor: JalapaoTheme.onPrimary,
                    ),
                    icon: const Icon(Icons.login, size: 18),
                    label: const Text(
                      'CHECK-IN',
                      style: TextStyle(
                        fontSize: 14,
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
    );
  }
}

class _OnSiteCard extends StatelessWidget {
  const _OnSiteCard({
    required this.reservation,
    required this.clock,
    required this.onCheckOut,
  });

  final Reservation reservation;
  final ValueListenable<DateTime> clock;
  final VoidCallback onCheckOut;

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
                              child: Text(
                                reservation.guestName,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                  color: JalapaoTheme.textPrimary,
                                ),
                                overflow: TextOverflow.ellipsis,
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
                          'Reserva: ${DateFormat('HH:mm').format(reservation.scheduledTime)} · Entrada: ${DateFormat('HH:mm').format(checkInTime)}',
                          style: const TextStyle(
                            fontSize: 12,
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
                        '${reservation.paxQty} PAX',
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
                          fontSize: 13,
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

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../config/app_config.dart';
import '../models/ephemeral_group_code.dart';
import '../models/manual_adjustment_event.dart';
import '../models/visit.dart';
import '../providers/place_provider.dart';
import '../providers/visit_provider.dart';
import '../services/auth_service.dart';
import '../services/printer/escpos_renderer.dart';
import '../services/printer/print_queue_service.dart';
import '../theme/jalapao_theme.dart';
import '../utils/secure_id.dart';
import '../widgets/ephemeral_code_badge.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/manual_adjustment_dialog.dart';
import '../widgets/pax_selector.dart';
import '../widgets/screen_header.dart';
import 'gestor_login_screen.dart';
import 'gestor_screen.dart';
import 'history_screen.dart';
import 'place_reservation_screen.dart';
import 'place_visits_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  /// Relógio isolado em [ValueNotifier]: apenas os badges de tempo reconstroem
  /// a cada segundo — elimina rebuilds de árvore inteira 60×/min.
  final ValueNotifier<DateTime> _clock = ValueNotifier<DateTime>(
    DateTime.now(),
  );
  Timer? _tickTimer;
  DateTime? _syncErrorSince;

  @override
  void initState() {
    super.initState();
    _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final vp = context.read<VisitProvider>();
      final pp = context.read<PlaceProvider>();
      final hasLiveState =
          vp.queueVisits.isNotEmpty ||
          vp.waterVisits.isNotEmpty ||
          vp.lastSyncError != null ||
          pp.lastSyncError != null;
      if (hasLiveState) {
        _clock.value = DateTime.now();
      }
    });
    // Seed atrativo + poolCapacity do place ativo (quando selecionado via SessionSelector)
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final pp = context.read<PlaceProvider>();
      final place = pp.getPlace(pp.activeSessionPlaceId ?? '');
      if (place != null) {
        final vp = context.read<VisitProvider>();
        final effectiveLimit = pp.effectiveInstantaneousCapacity(place);
        if (place.name != vp.atrativo || effectiveLimit != vp.poolCapacity) {
          vp.saveConfig(
            atrativo: place.name,
            tabletId: vp.tabletId,
            poolCapacity: effectiveLimit > 0 ? effectiveLimit : vp.poolCapacity,
            bathTimeMinutes: vp.bathTimeMinutes > 0 ? vp.bathTimeMinutes : 20,
          );
        }
      }
    });
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _clock.dispose();
    super.dispose();
  }

  /// QUEUE-01: emite o `queue_ticket` do grupo na fila física — `G-###`
  /// grande + QR `/fila/<queue_token>` quando o adapter declara `supportsQr`.
  /// Sem impressora pareada o job permanece pendente e o fluxo de campo não
  /// bloqueia (PRN-01 §4, fallback gracioso).
  Future<void> _enqueueQueueTicket(Visit visit) async {
    final queue = context.read<PrintQueueService?>();
    if (queue == null || !mounted) return;
    final vp = context.read<VisitProvider>();
    final pp = context.read<PlaceProvider>();
    final token = vp.queueTokenFor(visit.id);
    final queueUrl = token != null
        ? '${AppConfig.hubPublicUrl}/fila/$token'
        : null;
    // Largura fixa 80mm: todos os adapters pareáveis hoje reportam 80
    // (`PrinterCapabilities.paperWidthMm`); revisitar quando 58mm existir.
    final jobRef = 'prj_${SecureIds.short()}';
    final now = DateTime.now();
    final doc = EscPosRenderer.render(
      ReceiptPrintData(
        kind: PrintDocumentKind.queueTicket,
        placeName: vp.atrativo.isNotEmpty ? vp.atrativo : 'Atrativo',
        ticketLabel: visit.groupName ?? 'G-${visit.id}',
        paxQty: visit.paxQty,
        channel: 'walk_in',
        queueUrl: queueUrl,
        issuedAtUtc: now.toUtc().toIso8601String().substring(0, 19),
        issuedAtBrt: DateFormat('yyyy-MM-dd HH:mm').format(now),
      ),
      jobRef: jobRef,
    );
    try {
      await queue.enqueue(
        EnqueuePrintRequest(
          documentKind: 'queue_ticket',
          linkedRef: visit.id,
          payload: doc.payload,
          qrPayload: doc.qrPayload,
          cut: doc.cut,
          jobRef: jobRef,
          sessionId: pp.activeSessionPlaceId,
          placeId: pp.activeSessionPlaceId,
          deviceId: vp.tabletId.isEmpty ? null : vp.tabletId,
        ),
      );
    } catch (e) {
      // Falha de enfileiramento nunca bloqueia o check-in (PRN-01 §4).
      debugPrint('[DashboardScreen] queue_ticket enqueue falhou: $e');
    }
  }

  // ── Add to Queue Dialog ────────────────────────────
  void _showAddToQueueDialog() {
    int selected = 1;
    // Valores capturados via onChanged; TextField gerencia o controller
    // internamente, evitando dispose prematuro durante a animação de saída.
    String originCity = '';
    final visitProvider = context.read<VisitProvider>();
    final nextCode = visitProvider.nextGroupCode;
    final placeProvider = context.read<PlaceProvider>();
    final activePlaceId = placeProvider.activeSessionPlaceId;
    final activePlace = activePlaceId != null
        ? placeProvider.getPlace(activePlaceId)
        : null;
    final int activeLimit = activePlace != null
        ? placeProvider.effectiveInstantaneousCapacity(activePlace)
        : 0;
    final int maxPax = activeLimit > 0 ? activeLimit : 30;
    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          backgroundColor: JalapaoTheme.background,
          insetPadding: EdgeInsets.fromLTRB(
            40,
            24,
            40,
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
                    'CHEGADA DE GRUPO',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.displayMedium?.copyWith(
                      color: JalapaoTheme.primaryDeep,
                    ),
                  ),
                  const SizedBox(height: 20),
                  PaxSelector(
                    maxPax: maxPax,
                    selectedCount: selected,
                    activeColor: JalapaoTheme.primaryDeep,
                    label: 'Quantas Pessoas?',
                    onChanged: (v) => setDialogState(() => selected = v),
                  ),
                  const SizedBox(height: 18),
                  EphemeralCodeBadge(code: nextCode),
                  const SizedBox(height: 12),
                  TextField(
                    decoration: const InputDecoration(
                      labelText: 'Cidade de origem (opcional)',
                      hintText: 'Ex: Palmas, Brasília...',
                    ),
                    onChanged: (v) => originCity = v,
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
                        child: ElevatedButton(
                          onPressed: selected > 0
                              ? () async {
                                  HapticFeedback.mediumImpact();
                                  final visit = await context
                                      .read<VisitProvider>()
                                      .addToQueue(
                                        selected,
                                        originCity: originCity,
                                      );
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  unawaited(_enqueueQueueTicket(visit));
                                }
                              : null,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: JalapaoTheme.primaryDeep,
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                          ),
                          child: const Text('CONFIRMAR FILA'),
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

  // ── Move to Water Dialog ─────────────────────────────
  void _showMoveToWaterDialog(Visit visit) {
    final provider = context.read<VisitProvider>();
    final int maxAllowed = provider.poolCapacity - provider.currentOccupancy;
    final bool isOverCapacity = maxAllowed <= 0;
    int selected = 0;
    final int maxSelectable = visit.paxQty;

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
            constraints: const BoxConstraints(maxWidth: 480),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'ENTRAR NO FERVEDOURO',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.displayMedium?.copyWith(
                      color: JalapaoTheme.secondaryDeep,
                    ),
                  ),
                  const SizedBox(height: 10),
                  StatusPill(
                    icon: isOverCapacity
                        ? Icons.error
                        : Icons.check_circle_outline,
                    label: isOverCapacity
                        ? 'Piscina lotada (${maxAllowed.abs()} acima)'
                        : 'Vagas disponíveis: $maxAllowed',
                    color: isOverCapacity
                        ? JalapaoTheme.danger
                        : JalapaoTheme.ok,
                  ),
                  const SizedBox(height: 20),
                  PaxSelector(
                    maxPax: maxSelectable,
                    selectedCount: selected,
                    activeColor: JalapaoTheme.secondaryDeep,
                    label: 'Mergulhando',
                    onChanged: (v) => setDialogState(() => selected = v),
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
                        child: ElevatedButton(
                          onPressed: selected > 0
                              ? () {
                                  HapticFeedback.mediumImpact();
                                  final entryNow = DateTime.now();
                                  provider.moveToWater(visit, selected);
                                  // Gera PlaceVisit para o Hub (v2.1)
                                  final placeProvider = context
                                      .read<PlaceProvider>();
                                  final sessionPlaceId =
                                      placeProvider.activeSessionPlaceId;
                                  if (sessionPlaceId != null) {
                                    placeProvider.registerArrival(
                                      placeId: sessionPlaceId,
                                      paxQty: selected,
                                      id: visit.groupId.isNotEmpty
                                          ? visit.groupId
                                          : visit.id,
                                      arrivalTime: visit.arrivalTime,
                                      entryTime: entryNow,
                                      groupName: visit.groupName,
                                      originCity: visit.originCity,
                                    );
                                  }
                                  Navigator.pop(ctx);
                                }
                              : null,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: JalapaoTheme.secondaryDeep,
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                          ),
                          child: const Text('ENTRAR NA ÁGUA'),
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

  // ── Release Dialog ───────────────────────────────────
  void _releaseAndClosePlaceVisit(Visit visit) {
    HapticFeedback.mediumImpact();
    context.read<VisitProvider>().release(visit);
    final placeProvider = context.read<PlaceProvider>();
    if (placeProvider.activeSessionPlaceId != null) {
      placeProvider.registerExit(
        visit.groupId.isNotEmpty ? visit.groupId : visit.id,
      );
    }
  }

  void _showReleaseDialog(Visit visit) {
    int selected = 0;
    if (visit.paxQty == 1) {
      _releaseAndClosePlaceVisit(visit);
      return;
    }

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
            constraints: const BoxConstraints(maxWidth: 480),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'SAÍDA DO BANHO',
                    textAlign: TextAlign.center,
                    style: Theme.of(
                      context,
                    ).textTheme.displayMedium?.copyWith(color: JalapaoTheme.ok),
                  ),
                  const SizedBox(height: 20),
                  PaxSelector(
                    maxPax: visit.paxQty,
                    selectedCount: selected,
                    activeColor: JalapaoTheme.ok,
                    label: 'Saindo...',
                    onChanged: (v) => setDialogState(() => selected = v),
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
                        child: ElevatedButton(
                          onPressed: selected > 0
                              ? () {
                                  HapticFeedback.mediumImpact();
                                  context
                                      .read<VisitProvider>()
                                      .releasePartially(visit, selected);
                                  if (selected >= visit.paxQty) {
                                    final placeProvider = context
                                        .read<PlaceProvider>();
                                    if (placeProvider.activeSessionPlaceId !=
                                        null) {
                                      placeProvider.registerExit(
                                        visit.groupId.isNotEmpty
                                            ? visit.groupId
                                            : visit.id,
                                      );
                                    }
                                  }
                                  Navigator.pop(ctx);
                                }
                              : null,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: JalapaoTheme.ok,
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                          ),
                          child: const Text('CONFIRMAR SAÍDA'),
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

  Future<void> _confirmChangeSession(PlaceProvider placeProvider) async {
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
          style: TextStyle(color: JalapaoTheme.textPrimary),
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
    if (confirmed == true && mounted) {
      await placeProvider.clearActiveSession();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      body: SafeArea(
        child: Consumer<VisitProvider>(
          builder: (context, provider, _) {
            final placeProvider = context.watch<PlaceProvider>();
            final water = provider.waterVisits;
            return Column(
              children: [
                _buildHeader(provider, placeProvider),
                _buildDirectiveStrip(provider, water),
                _buildSyncErrorBanner(provider, placeProvider),
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // ── Left: Queue Column (Terra) ─────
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
                          child: _buildQueueColumn(provider),
                        ),
                      ),
                      // ── Right: Water Column (Fervedouro)
                      Expanded(child: _buildWaterColumn(provider, water)),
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

  /// Faixa de orientação baseada em regra + estimativa determinística de próxima troca
  /// (Bollenbach 2024 + Neubig 2024 + Putjorn 2025).
  Widget _buildDirectiveStrip(VisitProvider provider, List<Visit> water) {
    return FieldDirectiveBanner(
      occupancy: provider.currentOccupancy,
      capacity: provider.poolCapacity,
      trailing: water.isEmpty
          ? null
          : _NextCycleIndicator(
              clock: _clock,
              waterVisits: water,
              bathMinutes: provider.bathTimeMinutes,
              isFull:
                  provider.poolCapacity > 0 &&
                  provider.currentOccupancy >= provider.poolCapacity,
            ),
    );
  }

  /// 1.4: Banner de sync crítico só após 5 min de erro contínuo.
  Widget _buildSyncErrorBanner(VisitProvider vp, PlaceProvider pp) {
    final error = vp.lastSyncError ?? pp.lastSyncError;

    if (error == null) {
      _syncErrorSince = null;
      return const SizedBox.shrink();
    }

    _syncErrorSince ??= DateTime.now();

    return ValueListenableBuilder<DateTime>(
      valueListenable: _clock,
      builder: (context, now, _) {
        final since = _syncErrorSince;
        if (since == null) return const SizedBox.shrink();
        final errorDuration = now.difference(since);
        if (errorDuration.inMinutes < 5) {
          return const SizedBox.shrink();
        }

        return Container(
          color: JalapaoTheme.warn,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Row(
            children: [
              const Icon(
                Icons.cloud_off,
                color: JalapaoTheme.onPrimary,
                size: 18,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Offline (>${errorDuration.inMinutes}min) · dados salvos no tablet: $error',
                  style: const TextStyle(
                    color: JalapaoTheme.onPrimary,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              IconButton(
                tooltip: 'Fechar aviso de sync',
                onPressed: () {
                  if (vp.lastSyncError != null) vp.clearSyncError();
                  if (pp.lastSyncError != null) pp.clearSyncError();
                  setState(() => _syncErrorSince = null);
                },
                iconSize: 20,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints.tightFor(
                  width: JalapaoTheme.minTouch,
                  height: JalapaoTheme.minTouch,
                ),
                icon: const Icon(Icons.close, color: JalapaoTheme.onPrimary),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildHeader(VisitProvider provider, PlaceProvider placeProvider) {
    final authService = context.watch<AuthService>();
    final hasSyncError =
        provider.lastSyncError != null || placeProvider.lastSyncError != null;
    final placeName =
        placeProvider
            .getPlace(placeProvider.activeSessionPlaceId ?? '')
            ?.name ??
        (provider.atrativo.isNotEmpty ? provider.atrativo : 'Fervedouro');

    return ScreenHeader(
      leading: Container(
        margin: const EdgeInsets.only(right: 12),
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: JalapaoTheme.secondaryDeep.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(12),
        ),
        child: const Icon(
          Icons.water,
          color: JalapaoTheme.secondaryDeep,
          size: 26,
        ),
      ),
      title: Text(placeName.toUpperCase()),
      subtitle: Text(
        'Ciclo de Banho: ${provider.bathTimeMinutes}min · Limite: ${provider.poolCapacity} banhistas',
      ),
      actions: [
        IconButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => const PlaceReservationScreen()),
          ),
          icon: const Icon(
            Icons.calendar_month,
            color: JalapaoTheme.primaryDeep,
          ),
          tooltip: 'Reservas de Locais',
        ),
        IconButton(
          onPressed: () => Navigator.of(
            context,
          ).push(MaterialPageRoute(builder: (_) => const PlaceVisitsScreen())),
          icon: const Icon(Icons.people_rounded, color: JalapaoTheme.info),
          tooltip: 'Rastreio de Visitantes',
        ),
        Tooltip(
          message: authService.isLoggedIn
              ? 'Painel do Gestor (${authService.gestorName})'
              : 'Acesso do Gestor',
          child: IconButton(
            onPressed: () {
              if (authService.isLoggedIn) {
                Navigator.of(
                  context,
                ).push(MaterialPageRoute(builder: (_) => const GestorScreen()));
              } else {
                Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const GestorLoginScreen()),
                );
              }
            },
            icon: Icon(
              Icons.admin_panel_settings,
              color: authService.isLoggedIn
                  ? JalapaoTheme.ok
                  : JalapaoTheme.textMuted,
            ),
          ),
        ),
        IconButton(
          onPressed: () => Navigator.of(
            context,
          ).push(MaterialPageRoute(builder: (_) => const HistoryScreen())),
          icon: const Icon(Icons.history, color: JalapaoTheme.primaryDeep),
          tooltip: 'Histórico',
        ),
        IconButton(
          onPressed: () => _confirmChangeSession(placeProvider),
          icon: const Icon(Icons.swap_horiz, color: JalapaoTheme.textMuted),
          tooltip: 'Trocar local de monitoramento',
        ),
        const SizedBox(width: 4),
        SyncBadge(
          pending: provider.unsyncedCount,
          hasError: hasSyncError,
          onTap: () {
            HapticFeedback.selectionClick();
            provider.forceSync();
          },
          tooltip: hasSyncError
              ? (provider.lastSyncError ??
                    placeProvider.lastSyncError ??
                    'Erro de sync')
              : 'Sincronizar',
        ),
      ],
    );
  }

  Widget _buildQueueColumn(VisitProvider provider) {
    final queue = provider.queueVisits;
    final queuePax = queue.fold<int>(0, (sum, v) => sum + v.paxQty);

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 10),
          child: Row(
            children: [
              const Icon(
                Icons.groups,
                color: JalapaoTheme.primaryDeep,
                size: 22,
              ),
              const SizedBox(width: 8),
              const Text(
                '1. FILA DE ESPERA',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: JalapaoTheme.primaryDeep,
                  letterSpacing: 1.0,
                ),
              ),
              const Spacer(),
              StatusPill(
                label:
                    '${queue.length} GRUPOS${queuePax > 0 ? ' · $queuePax pax' : ''}',
                color: JalapaoTheme.primaryDeep,
              ),
            ],
          ),
        ),
        Expanded(
          child: queue.isEmpty
              ? const FieldEmptyState(
                  icon: Icons.eco,
                  title: 'Fila Vazia',
                  subtitle: 'Ninguém esperando na terra firme.',
                  color: JalapaoTheme.primaryDeep,
                )
              : ListView.builder(
                  padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
                  itemCount: queue.length,
                  itemBuilder: (context, index) => _QueueCard(
                    visit: queue[index],
                    position: index + 1,
                    clock: _clock,
                    onCallToWater: () {
                      HapticFeedback.lightImpact();
                      _showMoveToWaterDialog(queue[index]);
                    },
                    onRemove: () {
                      HapticFeedback.selectionClick();
                      _confirmRemoveFromQueue(provider, queue[index]);
                    },
                  ),
                ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
          child: SizedBox(
            width: double.infinity,
            height: 64,
            child: ElevatedButton.icon(
              onPressed: _showAddToQueueDialog,
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.primaryDeep,
                foregroundColor: JalapaoTheme.onPrimary,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              icon: const Icon(Icons.add, size: 28),
              label: const Text(
                'NOVO GRUPO',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.6,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  ({String actorId, String actorRole}) _resolveActor(VisitProvider provider) {
    final authService = context.read<AuthService>();
    if (authService.isLoggedIn &&
        authService.gestorName != null &&
        authService.gestorName!.trim().isNotEmpty) {
      final rawRole = authService.pb.authStore.record?.data['role'] as String?;
      final role =
          const {'gestor', 'coordenador', 'admin', 'fiscal'}.contains(rawRole)
          ? rawRole!
          : 'gestor';
      return (actorId: authService.gestorName!.trim(), actorRole: role);
    }
    final dev = provider.tabletId.trim().isNotEmpty
        ? provider.tabletId.trim()
        : 'tablet-sem-id';
    return (actorId: 'operador:$dev', actorRole: 'operador');
  }

  Future<void> _confirmRemoveFromQueue(
    VisitProvider provider,
    Visit visit,
  ) async {
    final actor = _resolveActor(provider);
    final code = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
    );
    final result = await showQueueRemovalReasonDialog(
      context: context,
      groupCode: code,
      paxQty: visit.paxQty,
      actorId: actor.actorId,
    );
    if (result == null || !mounted) return;
    final placeId = context.read<PlaceProvider>().activeSessionPlaceId;
    await provider.removeFromQueueAudited(
      visit,
      reasonCategory: result.reasonCategory,
      reason: result.reason,
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      placeId: placeId,
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Remoção de $code registrada em trilha auditável.'),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  // ── Auditable Manual Adjustment Dialog (AUD-3) ───────
  Future<void> _showCapacityDialog(VisitProvider provider) async {
    final actor = _resolveActor(provider);
    final placeProvider = context.read<PlaceProvider>();
    final placeId = placeProvider.activeSessionPlaceId;
    final placeName =
        placeProvider.getPlace(placeId ?? '')?.name ??
        (provider.atrativo.isNotEmpty ? provider.atrativo : 'Fervedouro');

    final submission = await showManualAdjustmentDialog(
      context: context,
      placeName: placeName,
      actorId: actor.actorId,
      currentOccupancy: provider.currentOccupancy,
      currentCapacity: provider.poolCapacity,
      allowCapacityAdjustment: true,
    );
    if (submission == null || !mounted) return;

    if (submission.adjustmentType == ManualAdjustmentType.capacityOverride) {
      await provider.adjustPoolCapacity(
        newCapacity: submission.newValue,
        reasonCategory: submission.reasonCategory,
        reason: submission.reason,
        actorId: actor.actorId,
        actorRole: actor.actorRole,
        placeId: placeId,
      );
    } else {
      await provider.adjustWaterOccupancy(
        newOccupancy: submission.newValue,
        reasonCategory: submission.reasonCategory,
        reason: submission.reason,
        actorId: actor.actorId,
        actorRole: actor.actorRole,
        placeId: placeId,
      );
    }

    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          '${ManualAdjustmentType.label(submission.adjustmentType)} registrado em log imutável.',
        ),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  Widget _buildWaterColumn(VisitProvider provider, List<Visit> water) {
    final int occ = provider.currentOccupancy;
    final int cap = provider.poolCapacity;

    return Container(
      color: JalapaoTheme.secondary.withValues(alpha: 0.06),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 10),
            child: Row(
              children: [
                const Icon(
                  Icons.pool,
                  color: JalapaoTheme.secondaryDeep,
                  size: 22,
                ),
                const SizedBox(width: 8),
                const Text(
                  '2. NA ÁGUA',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: JalapaoTheme.secondaryDeep,
                    letterSpacing: 1.0,
                  ),
                ),
                const Spacer(),
                OccupancyGaugePill(
                  occupancy: occ,
                  capacity: cap,
                  hint: 'segure p/ ajustar',
                  onLongPress: () => _showCapacityDialog(provider),
                ),
              ],
            ),
          ),
          Expanded(
            child: water.isEmpty
                ? const FieldEmptyState(
                    icon: Icons.water_drop_outlined,
                    title: 'Fervedouro Vazio',
                    subtitle: 'Águas calmas e prontas para o próximo grupo.',
                    color: JalapaoTheme.secondaryDeep,
                  )
                : ListView.builder(
                    padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
                    itemCount: water.length,
                    itemBuilder: (context, index) => _WaterCard(
                      visit: water[index],
                      bathMinutes: provider.bathTimeMinutes,
                      clock: _clock,
                      onRelease: () {
                        HapticFeedback.lightImpact();
                        _showReleaseDialog(water[index]);
                      },
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

/// Card de grupo na fila de espera — sem duplicação `×4 / 4 PAX`, com ordem
/// explícita (`#1 PRÓXIMO`), cue tátil `CHAMAR →` e alvo de remoção isolado.
class _QueueCard extends StatelessWidget {
  const _QueueCard({
    required this.visit,
    required this.position,
    required this.clock,
    required this.onCallToWater,
    required this.onRemove,
  });

  final Visit visit;
  final int position;
  final ValueListenable<DateTime> clock;
  final VoidCallback onCallToWater;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final isFirst = position == 1;
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
    );
    final hasOrigin = visit.originCity != null && visit.originCity!.isNotEmpty;

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: JalapaoTheme.cardQueue,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          onTap: onCallToWater,
          borderRadius: BorderRadius.circular(16),
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: isFirst
                    ? JalapaoTheme.primaryDeep
                    : JalapaoTheme.outline,
                width: isFirst ? 2.5 : 1.5,
              ),
            ),
            child: Row(
              children: [
                // Posição + contagem PAX
                Container(
                  constraints: const BoxConstraints(minWidth: 74),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: JalapaoTheme.surface,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isFirst
                          ? JalapaoTheme.primaryDeep
                          : JalapaoTheme.outline,
                      width: 1.5,
                    ),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        '${visit.paxQty} PAX',
                        style: const TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w700,
                          color: JalapaoTheme.textPrimary,
                          fontFeatures: JalapaoTheme.tabularFigures,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        isFirst ? '#1 PRÓXIMO' : '#$position NA FILA',
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.4,
                          color: isFirst
                              ? JalapaoTheme.primaryDeep
                              : JalapaoTheme.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 14),
                // Identidade + tempo de espera (atualiza isolado via ValueListenable)
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        groupCode,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w700,
                          color: JalapaoTheme.textPrimary,
                          fontFeatures: JalapaoTheme.tabularFigures,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 10,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          ValueListenableBuilder<DateTime>(
                            valueListenable: clock,
                            builder: (context, now, _) {
                              final diff = now.difference(visit.arrivalTime);
                              final text = diff.inHours > 0
                                  ? '${diff.inHours}h ${diff.inMinutes % 60}min de espera'
                                  : '${diff.inMinutes}min de espera';
                              return Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(
                                    Icons.schedule,
                                    size: 14,
                                    color: JalapaoTheme.textMuted,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    text,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      color: JalapaoTheme.textMuted,
                                      fontWeight: FontWeight.w600,
                                      fontFeatures: JalapaoTheme.tabularFigures,
                                    ),
                                  ),
                                ],
                              );
                            },
                          ),
                          if (hasOrigin)
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(
                                  Icons.location_on_outlined,
                                  size: 14,
                                  color: JalapaoTheme.textMuted,
                                ),
                                const SizedBox(width: 2),
                                Text(
                                  visit.originCity!,
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: JalapaoTheme.textMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                // Affordance explícita: tocar chama o grupo para a água
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: JalapaoTheme.secondaryDeep,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        'ÁGUA',
                        style: TextStyle(
                          color: JalapaoTheme.onPrimary,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.5,
                        ),
                      ),
                      SizedBox(width: 4),
                      Icon(
                        Icons.arrow_forward,
                        color: JalapaoTheme.onPrimary,
                        size: 16,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                // Remoção isolada com alvo ≥48dp e borda clara
                Container(
                  decoration: BoxDecoration(
                    color: JalapaoTheme.surface,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(
                      color: JalapaoTheme.danger.withValues(alpha: 0.45),
                      width: 1.5,
                    ),
                  ),
                  child: IconButton(
                    tooltip: 'Remover da fila',
                    onPressed: onRemove,
                    icon: const Icon(Icons.close, color: JalapaoTheme.danger),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Card de grupo na água — timer tabular de alto contraste sobre superfície limpa,
/// progresso do ciclo de banho e alerta inequívoco quando o tempo excede.
class _WaterCard extends StatelessWidget {
  const _WaterCard({
    required this.visit,
    required this.bathMinutes,
    required this.clock,
    required this.onRelease,
  });

  final Visit visit;
  final int bathMinutes;
  final ValueListenable<DateTime> clock;
  final VoidCallback onRelease;

  @override
  Widget build(BuildContext context) {
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
    );
    final hasOrigin = visit.originCity != null && visit.originCity!.isNotEmpty;

    return ValueListenableBuilder<DateTime>(
      valueListenable: clock,
      builder: (context, now, _) {
        final info = _computeTimer(now);
        final borderColor = info.isExpired
            ? JalapaoTheme.danger
            : (info.isEndingSoon
                  ? JalapaoTheme.warn
                  : JalapaoTheme.secondaryDeep);

        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Material(
            color: JalapaoTheme.cardWater,
            borderRadius: BorderRadius.circular(16),
            child: InkWell(
              onTap: onRelease,
              borderRadius: BorderRadius.circular(16),
              child: Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: borderColor,
                    width: info.isExpired ? 3 : 2,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        // Identidade + banhistas (preserva texto 'banhista' p/ E2E)
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Wrap(
                                spacing: 8,
                                runSpacing: 6,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 4,
                                    ),
                                    decoration: BoxDecoration(
                                      color: JalapaoTheme.surface,
                                      borderRadius: BorderRadius.circular(8),
                                      border: Border.all(
                                        color: JalapaoTheme.secondaryDeep,
                                        width: 1.5,
                                      ),
                                    ),
                                    child: Text(
                                      '${visit.paxQty} banhista${visit.paxQty > 1 ? 's' : ''}',
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w700,
                                        color: JalapaoTheme.secondaryDeep,
                                        fontFeatures:
                                            JalapaoTheme.tabularFigures,
                                      ),
                                    ),
                                  ),
                                  if (info.isExpired)
                                    const StatusPill(
                                      label: 'CHAMAR SAÍDA',
                                      color: JalapaoTheme.danger,
                                      icon: Icons.notifications_active,
                                      solid: true,
                                    )
                                  else if (info.isEndingSoon)
                                    const StatusPill(
                                      label: 'FINALIZANDO',
                                      color: JalapaoTheme.warn,
                                      icon: Icons.hourglass_bottom,
                                    ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              Text(
                                groupCode,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w700,
                                  color: JalapaoTheme.textPrimary,
                                  fontFeatures: JalapaoTheme.tabularFigures,
                                ),
                              ),
                              if (hasOrigin)
                                Text(
                                  visit.originCity!,
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: JalapaoTheme.textMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        // Timer tabular em superfície sólida de alto contraste
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: info.isExpired
                                    ? JalapaoTheme.danger
                                    : JalapaoTheme.surface,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: info.isExpired
                                      ? JalapaoTheme.danger
                                      : borderColor,
                                  width: 2,
                                ),
                              ),
                              child: Text(
                                info.label,
                                style: TextStyle(
                                  fontSize: 26,
                                  fontWeight: FontWeight.w700,
                                  fontFeatures: JalapaoTheme.tabularFigures,
                                  color: info.isExpired
                                      ? JalapaoTheme.onPrimary
                                      : (info.isEndingSoon
                                            ? JalapaoTheme.warn
                                            : JalapaoTheme.textPrimary),
                                ),
                              ),
                            ),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.logout,
                                  size: 14,
                                  color: info.isExpired
                                      ? JalapaoTheme.danger
                                      : JalapaoTheme.secondaryDeep,
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  'Toque p/ saída',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: info.isExpired
                                        ? JalapaoTheme.danger
                                        : JalapaoTheme.secondaryDeep,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: LinearProgressIndicator(
                        value: info.progress,
                        minHeight: 6,
                        backgroundColor: JalapaoTheme.surface,
                        valueColor: AlwaysStoppedAnimation<Color>(borderColor),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  _TimerInfo _computeTimer(DateTime now) {
    if (visit.entryTime == null) {
      return const _TimerInfo(
        label: '--:--',
        progress: 0,
        isExpired: false,
        isEndingSoon: false,
      );
    }
    final elapsed = now.difference(visit.entryTime!);
    final totalSeconds = bathMinutes > 0 ? bathMinutes * 60 : 1200;
    final total = Duration(seconds: totalSeconds);
    final remaining = total - elapsed;
    final progress = (elapsed.inSeconds / totalSeconds).clamp(0.0, 1.0);

    if (remaining.isNegative) {
      final over = elapsed - total;
      return _TimerInfo(
        label:
            '+${over.inMinutes}:${(over.inSeconds % 60).toString().padLeft(2, '0')}',
        progress: 1.0,
        isExpired: true,
        isEndingSoon: false,
      );
    }
    return _TimerInfo(
      label:
          '${remaining.inMinutes}:${(remaining.inSeconds % 60).toString().padLeft(2, '0')}',
      progress: progress,
      isExpired: false,
      isEndingSoon: remaining.inMinutes < 5,
    );
  }
}

/// Indicador determinístico de próxima troca (Bollenbach 2024 + Neubig 2024).
class _NextCycleIndicator extends StatelessWidget {
  const _NextCycleIndicator({
    required this.clock,
    required this.waterVisits,
    required this.bathMinutes,
    required this.isFull,
  });

  final ValueListenable<DateTime> clock;
  final List<Visit> waterVisits;
  final int bathMinutes;
  final bool isFull;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<DateTime>(
      valueListenable: clock,
      builder: (context, now, _) {
        final withEntry = waterVisits
            .where((v) => v.entryTime != null)
            .toList();
        if (withEntry.isEmpty) return const SizedBox.shrink();

        withEntry.sort((a, b) => a.entryTime!.compareTo(b.entryTime!));
        final oldest = withEntry.first;
        final total = Duration(minutes: bathMinutes > 0 ? bathMinutes : 20);
        final remaining = total - now.difference(oldest.entryTime!);

        final String text = remaining.isNegative
            ? 'Ciclo vencido · liberar ${oldest.paxQty} pax'
            : 'Próxima troca em ~${remaining.inMinutes + 1} min';
        final Color color = remaining.isNegative
            ? JalapaoTheme.danger
            : JalapaoTheme.secondaryDeep;

        return StatusPill(
          icon: Icons.timer_outlined,
          label: text,
          color: isFull ? JalapaoTheme.textPrimary : color,
        );
      },
    );
  }
}

class _TimerInfo {
  const _TimerInfo({
    required this.label,
    required this.progress,
    required this.isExpired,
    required this.isEndingSoon,
  });

  final String label;
  final double progress;
  final bool isExpired;
  final bool isEndingSoon;
}

import '../services/queue/queue_lookup.dart';

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../config/app_config.dart';
import '../models/ephemeral_group_code.dart';
import '../models/manual_adjustment_event.dart';
import '../models/visit.dart';
import '../providers/enterprise_provider.dart';
import '../providers/place_provider.dart';
import '../providers/visit_provider.dart';
import '../services/auth_service.dart';
import '../services/payments/entrance_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../services/printer/printer_manager.dart';
import '../theme/jalapao_theme.dart';
import '../utils/people_text.dart';
import '../widgets/today_events_banner.dart';
import '../widgets/entrance_charge_sheet.dart';
import '../widgets/queue_qr_fallback_dialog.dart';
import '../widgets/ephemeral_code_badge.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/manual_adjustment_dialog.dart';
import '../widgets/pax_selector.dart';
import '../widgets/screen_header.dart';
import 'gestor_login_screen.dart';
import 'gestor_screen.dart';
import 'history_screen.dart';
import 'records_screen.dart';
import '../models/tourist_origin.dart';
import '../widgets/origin_picker.dart';
import 'ticket_verify_screen.dart';
import '../widgets/sales_actions.dart';
import 'place_visits_screen.dart';
import '../services/device_session.dart';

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
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      final pp = context.read<PlaceProvider>();
      final place = pp.getPlace(pp.activeSessionPlaceId ?? '');
      if (place != null) {
        final vp = context.read<VisitProvider>();
        // Ciclo configurado do local inicializa o ritmo do turno uma vez
        // por sessão (#372); ajuste rápido do operador segue local.
        await vp.initializeBathCycleForPlace(place);
        if (!mounted) return;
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

  /// PAY-8: cobranca de entrada opt-in, oferecida DEPOIS do grupo entrar
  /// na fila — nunca condicao de acesso nem bloqueio do fluxo.
  void _offerEntranceCharge({required int paxQty}) {
    final pp = context.read<PlaceProvider>();
    final placeId = pp.activeSessionPlaceId;
    final place = placeId == null ? null : pp.getPlace(placeId);
    if (!EntranceChargeService.shouldOffer(
          place,
          normativeEntries: pp.normativeCapacities,
        ) ||
        !mounted) {
      return;
    }
    final chargePlace = place!;
    final chargePlaceId = placeId!;
    // Post-frame: mesmo motivo do counter — evita lookup de
    // MaterialLocalizations durante a transicao de rotas.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(
        showEntranceChargeSheet(
          context,
          service: EntranceChargeService(
            api: PayApiClient(),
            pb: DeviceSession.client(),
          ),
          placeId: chargePlaceId,
          placeName: chargePlace.name,
          paxQty: paxQty,
        ),
      );
    });
  }

  /// URL pública de acompanhamento da fila — token opaco, sem login e sem PII.
  String? _queueUrlFor(Visit visit) {
    final token = context.read<VisitProvider>().queueTokenFor(visit.id);
    return token == null ? null : '${AppConfig.hubPublicUrl}/fila/$token';
  }

  String _queuePlaceName(VisitProvider vp, PlaceProvider pp) {
    final place = pp.getPlace(pp.activeSessionPlaceId ?? '');
    return place?.name ?? (vp.atrativo.isNotEmpty ? vp.atrativo : 'Atrativo');
  }

  /// QUEUE-01: emite o `queue_ticket` durável do grupo — documento operacional
  /// auditável (`receipts`) + via física na `print_queue`. O QR público
  /// `/fila/<queue_token>` é o único identificador turista-usável; nenhum nome
  /// ou dado de turista entra no papel.
  Future<void> _enqueueQueueTicket(Visit visit) async {
    final ent = context.read<EnterpriseProvider?>();
    if (ent == null || !mounted) return;
    final vp = context.read<VisitProvider>();
    final pp = context.read<PlaceProvider>();
    final queueUrl = _queueUrlFor(visit);
    final placeId = pp.activeSessionPlaceId ?? vp.atrativo;
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
    );
    try {
      await ent.issueQueueTicket(
        placeId: placeId,
        placeName: _queuePlaceName(vp, pp),
        linkedRef: visit.id,
        ticketLabel: groupCode,
        paxQty: visit.paxQty,
        queueUrl: queueUrl,
        sessionId: pp.activeSessionPlaceId,
        deviceId: vp.tabletId.isEmpty ? null : vp.tabletId,
      );
    } catch (e) {
      // Falha de emissão/impressão nunca bloqueia o check-in (PRN-01 §4).
      debugPrint('[DashboardScreen] queue_ticket issue falhou: $e');
    }
  }

  /// Reimpressão auditada da senha quando o papel se perde/rasga. A via nova
  /// preserva número e QR e incrementa `reprint_count` no documento local e na
  /// trilha sincronizada — não é uma senha nova nem altera a posição da fila.
  Future<void> _reprintQueueTicket(Visit visit) async {
    final ent = context.read<EnterpriseProvider?>();
    if (ent == null || !mounted) return;
    final vp = context.read<VisitProvider>();
    final pp = context.read<PlaceProvider>();
    final receipt = ent.receiptForLinkedRef(visit.id);
    if (receipt == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Senha ainda não emitida neste tablet.')),
      );
      return;
    }
    try {
      final updated = await ent.reprintQueueTicket(
        receipt.id,
        placeName: _queuePlaceName(vp, pp),
        queueUrl: _queueUrlFor(visit),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Reimpressão #${updated.reprintCount} enviada para a fila de impressão.',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Falha ao reimprimir senha: $e')));
    }
  }

  /// QUEUE-01 fallback sem impressora: mostra o QR `/fila/<token>` grande na
  /// tela do proprio tablet para o turista fotografar com o celular. E o
  /// unico caminho de acompanhamento quando nada vai sair impresso — sem
  /// impressora pareada o ticket fisico simplesmente nao existe.
  Future<void> _showQueueQrDialog(Visit visit) async {
    final vp = context.read<VisitProvider>();
    final token = vp.queueTokenFor(visit.id);
    if (token == null) return;
    final url = '${AppConfig.hubPublicUrl}/fila/$token';
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
    );
    final canReprint =
        context.read<EnterpriseProvider?>()?.receiptForLinkedRef(visit.id) !=
        null;
    await showDialog<void>(
      context: context,
      // barrierLabel explicito — o lookup de MaterialLocalizations.of falha
      // em invocacao pos-await nesta arvore (mesma raiz do bug PAY-8).
      barrierLabel: 'Fechar',
      builder: (dialogContext) => QueueQrFallbackDialog(
        groupCode: groupCode,
        url: url,
        canReprint: canReprint,
        onReprint: () {
          Navigator.pop(dialogContext);
          unawaited(_reprintQueueTicket(visit));
        },
      ),
    );
  }

  /// Sem impressora pareada nada sai no papel — depois do check-in o QR da
  /// fila aparece automaticamente na tela para o turista fotografar.
  bool get _noPrinterPaired =>
      context.read<PrinterManager>().printerRef == null;

  // ── Add to Queue Dialog ────────────────────────────
  void _showAddToQueueDialog() {
    int selected = 1;
    int convoyGroups = 1;
    // Trava de envio: o diálogo só fecha depois de `addToQueue`; sem ela,
    // um segundo toque nessa janela registrava o grupo duas vezes.
    bool submitting = false;
    // Valores capturados via onChanged; TextField gerencia o controller
    // internamente, evitando dispose prematuro durante a animação de saída.
    var origins = <OriginShare>[];
    final visitProvider = context.read<VisitProvider>();
    final nextCode = visitProvider.nextGroupCode;
    final originSuggestions = visitProvider.frequentOrigins;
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
                    style: Theme.of(context).textTheme.displayMedium
                        ?.copyWith(color: JalapaoTheme.primaryDeep),
                  ),
                  const SizedBox(height: 20),
                  PaxSelector(
                    maxPax: maxPax,
                    selectedCount: selected,
                    activeColor: JalapaoTheme.primaryDeep,
                    label: 'Quantas Pessoas?',
                    onChanged: (v) => setDialogState(() {
                      selected = v;
                      origins = TouristOrigins.scale(origins, v);
                    }),
                  ),
                  const SizedBox(height: 18),
                  EphemeralCodeBadge(code: nextCode),
                  const SizedBox(height: 12),
                  // Grupo misto: origens com quantas pessoas de cada lugar.
                  // No comboio, vale para cada grupo.
                  OriginField(
                    totalPax: selected,
                    value: origins,
                    suggestions: originSuggestions,
                    onChanged: (v) => setDialogState(() => origins = v),
                  ),
                  const SizedBox(height: 18),
                  // Síntese #5 — chegada de comboio: N grupos do mesmo
                  // comboio entram na fila em segundos (1 toque extra).
                  Text(
                    'COMBOIO — GRUPOS NA MESMA CHEGADA',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: JalapaoTheme.textMuted,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.6,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    alignment: WrapAlignment.center,
                    children: [
                      for (var n = 1; n <= 6; n++)
                        InkWell(
                          onTap: () {
                            HapticFeedback.selectionClick();
                            setDialogState(() => convoyGroups = n);
                          },
                          borderRadius: BorderRadius.circular(14),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 140),
                            constraints: const BoxConstraints(
                              minWidth: JalapaoTheme.minTouch,
                              minHeight: JalapaoTheme.minTouch,
                            ),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 10,
                            ),
                            decoration: BoxDecoration(
                              color: convoyGroups == n
                                  ? JalapaoTheme.surface
                                  : JalapaoTheme.textSync.withValues(
                                      alpha: 0.06,
                                    ),
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                color: convoyGroups == n
                                    ? JalapaoTheme.primaryDeep
                                    : JalapaoTheme.outline,
                                width: convoyGroups == n ? 2.5 : 1.5,
                              ),
                            ),
                            child: Text(
                              n == 1 ? '1' : '×$n',
                              style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                fontFeatures: JalapaoTheme.tabularFigures,
                                color: convoyGroups == n
                                    ? JalapaoTheme.primaryDeep
                                    : JalapaoTheme.textPrimary,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                  if (convoyGroups > 1)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        '$convoyGroups grupos × ${peopleCount(selected)} — códigos sequenciais',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 14,
                          color: JalapaoTheme.textMuted,
                          fontWeight: FontWeight.w600,
                        ),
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
                        child: ElevatedButton(
                          onPressed: selected > 0 && !submitting
                              ? () async {
                                  setDialogState(() => submitting = true);
                                  HapticFeedback.mediumImpact();
                                  final vp = context.read<VisitProvider>();
                                  final fixed = TouristOrigins.scale(
                                    origins,
                                    selected,
                                  );
                                  final originCity = TouristOrigins.summary(
                                    fixed,
                                  );
                                  final originsJson = TouristOrigins.encode(
                                    fixed,
                                  );
                                  final List<Visit> visits;
                                  try {
                                    visits = convoyGroups > 1
                                        ? await vp.addConvoyToQueue(
                                            groups: convoyGroups,
                                            paxPerGroup: selected,
                                            originCity: originCity,
                                            originsJson: originsJson,
                                          )
                                        : [
                                            await vp.addToQueue(
                                              selected,
                                              originCity: originCity,
                                              originsJson: originsJson,
                                            ),
                                          ];
                                  } catch (_) {
                                    // Falhou sem registrar: libera o botão.
                                    if (ctx.mounted) {
                                      setDialogState(() => submitting = false);
                                    }
                                    rethrow;
                                  }
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  for (final v in visits) {
                                    unawaited(_enqueueQueueTicket(v));
                                  }
                                  // Sem impressora o ticket fisico nao
                                  // existe — o QR na tela e o unico jeito
                                  // do turista acompanhar a fila. Foto do
                                  // QR e rapida; cobranca vem depois.
                                  if (_noPrinterPaired && mounted) {
                                    await _showQueueQrDialog(visits.first);
                                  }
                                  if (!mounted) return;
                                  _offerEntranceCharge(
                                    paxQty: selected * convoyGroups,
                                  );
                                }
                              : null,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: JalapaoTheme.primaryDeep,
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                          ),
                          child: Text(
                            convoyGroups > 1
                                ? 'CONFIRMAR $convoyGroups GRUPOS'
                                : 'CONFIRMAR FILA',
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

  // ── Move to Water Dialog ─────────────────────────────
  /// Fluxo com portaria: o cobrador registra a chegada e gera o `G-###`;
  /// o operador da água pergunta o número ao turista e abre o grupo aqui.
  ///
  /// O diálogo só devolve o grupo escolhido; o de "entrar na água" abre
  /// depois que este saiu da tela (abrir um sobre o outro, com o campo de
  /// texto ainda animando, quebrava a árvore de widgets no tablet).
  Future<void> _showLocateGroupDialog(VisitProvider provider) async {
    final chosen = await showDialog<Visit>(
      context: context,
      builder: (_) => _LocateGroupDialog(provider: provider),
    );
    if (chosen == null || !mounted) return;
    _showMoveToWaterDialog(chosen);
  }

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
                    style: Theme.of(context).textTheme.displayMedium
                        ?.copyWith(color: JalapaoTheme.secondaryDeep),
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
                                      originsJson: visit.originsJson,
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
    final visitProvider = context.read<VisitProvider>();
    final placeProvider = context.read<PlaceProvider>();
    final pvId = visit.groupId.isNotEmpty ? visit.groupId : visit.id;
    final hasSession = placeProvider.activeSessionPlaceId != null;
    visitProvider.release(visit);
    if (hasSession) {
      placeProvider.registerExit(pvId);
    }
    _showUndoReleaseSnack(
      visitProvider: visitProvider,
      placeProvider: placeProvider,
      visit: visit,
      exitedCount: visit.paxQty,
      closedPlaceVisit: hasSession,
      placeVisitId: pvId,
    );
  }

  void _showUndoReleaseSnack({
    required VisitProvider visitProvider,
    required PlaceProvider placeProvider,
    required Visit visit,
    required int exitedCount,
    required bool closedPlaceVisit,
    required String placeVisitId,
    Visit? splitConcluded,
  }) {
    if (!mounted) return;
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
    );
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text('Saída de $groupCode registrada.'),
          duration: const Duration(seconds: 6),
          action: SnackBarAction(
            label: 'Desfazer',
            onPressed: () async {
              await visitProvider.undoRelease(
                visit,
                splitConcluded: splitConcluded,
                restoredPax: splitConcluded != null ? exitedCount : null,
              );
              if (closedPlaceVisit) {
                await placeProvider.undoExit(
                  placeVisitId,
                  reason: 'desfazer rápido na tela do posto',
                );
              }
            },
          ),
        ),
      );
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
                    style: Theme.of(context).textTheme.displayMedium
                        ?.copyWith(color: JalapaoTheme.ok),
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
                              ? () async {
                                  HapticFeedback.mediumImpact();
                                  final visitProvider = context
                                      .read<VisitProvider>();
                                  final placeProvider = context
                                      .read<PlaceProvider>();
                                  final pvId = visit.groupId.isNotEmpty
                                      ? visit.groupId
                                      : visit.id;
                                  final isFull = selected >= visit.paxQty;
                                  final hasSession =
                                      placeProvider.activeSessionPlaceId !=
                                      null;
                                  final split = await visitProvider
                                      .releasePartially(visit, selected);
                                  if (isFull && hasSession) {
                                    await placeProvider.registerExit(pvId);
                                  }
                                  if (!ctx.mounted) return;
                                  Navigator.pop(ctx);
                                  _showUndoReleaseSnack(
                                    visitProvider: visitProvider,
                                    placeProvider: placeProvider,
                                    visit: visit,
                                    exitedCount: selected,
                                    closedPlaceVisit: isFull && hasSession,
                                    placeVisitId: pvId,
                                    splitConcluded: split,
                                  );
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
                  const SizedBox(height: 12),
                  // Síntese #2 + §1.1 — política real de campo: "saia e volte
                  // para o fim da fila para repetir quantas vezes quiser".
                  // O grupo preserva `group_id`, `G-###` e o `queue_token`
                  // do ticket (contrato queue-notification §6).
                  SizedBox(
                    width: double.infinity,
                    height: JalapaoTheme.minTouch,
                    child: OutlinedButton.icon(
                      onPressed: selected > 0
                          ? () {
                              HapticFeedback.mediumImpact();
                              context.read<VisitProvider>().returnToQueue(
                                visit,
                                paxCount: selected,
                              );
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
                      style: OutlinedButton.styleFrom(
                        side: const BorderSide(
                          color: JalapaoTheme.primaryDeep,
                          width: 1.5,
                        ),
                        foregroundColor: JalapaoTheme.primaryDeep,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      icon: const Icon(Icons.replay, size: 20),
                      label: const Text(
                        'SAIR E VOLTAR AO FIM DA FILA',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.4,
                          fontSize: 14,
                        ),
                      ),
                    ),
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
                PendingOutboxBanner(
                  pending: provider.pendingOutboxCount,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    provider.forceSync();
                  },
                ),
                // EVT-1: programação do dia — tags glanceable no painel
                if (placeProvider.activeSessionPlaceId != null)
                  TodayEventsBanner(
                    placeId: placeProvider.activeSessionPlaceId!,
                  ),
                _buildDirectiveStrip(provider, water),
                _buildStaleGroupsBanner(provider),
                _buildSyncErrorBanner(provider, placeProvider),
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // ── Left: Queue Column (Terra) ─────
                      Expanded(
                        child: Container(
                          decoration: BoxDecoration(
                            color: JalapaoTheme.cardQueue.withValues(
                              alpha: 0.35,
                            ),
                            border: const Border(
                              right: BorderSide(
                                color: JalapaoTheme.outline,
                                width: 2.5,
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
      trailing: provider.isGuestExclusiveMode
          ? const StatusPill(
              label: 'NOITE EXCLUSIVA',
              color: JalapaoTheme.secondaryDeep,
              icon: Icons.nights_stay,
              solid: true,
            )
          : water.isEmpty
          ? null
          : _NextCycleIndicator(
              clock: _clock,
              waterVisits: water,
              bathMinutes: provider.effectiveCycleMinutes,
              isFull:
                  provider.poolCapacity > 0 &&
                  provider.currentOccupancy >= provider.poolCapacity,
            ),
    );
  }

  /// 1.4: Banner de sync crítico só após 5 min de erro contínuo.
  /// Grupos esquecidos abertos de um dia anterior (decisão 2026-12-11):
  /// avisa e oferece encerrar como *estimado*, com ajuste auditável.
  Widget _buildStaleGroupsBanner(VisitProvider vp) {
    final stale = vp.staleVisits;
    if (stale.isEmpty) return const SizedBox.shrink();
    final pax = stale.fold<int>(0, (s, v) => s + v.paxQty);
    final n = stale.length;
    return Container(
      color: JalapaoTheme.warn,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Row(
        children: [
          const Icon(Icons.history, color: JalapaoTheme.onPrimary, size: 20),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              n == 1
                  ? '1 grupo ($pax pessoas) aberto desde um dia anterior'
                  : '$n grupos ($pax pessoas) abertos desde dias anteriores',
              style: const TextStyle(
                color: JalapaoTheme.onPrimary,
                fontSize: 14,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          SizedBox(
            height: JalapaoTheme.minTouch,
            child: TextButton(
              onPressed: () => _confirmCloseStale(vp, n, pax),
              style: TextButton.styleFrom(
                foregroundColor: JalapaoTheme.onPrimary,
              ),
              child: const Text(
                'ENCERRAR COMO ESTIMADO',
                style: TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmCloseStale(VisitProvider vp, int n, int pax) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Encerrar grupos antigos?'),
        content: Text(
          '$n grupo(s), $pax pessoa(s), ficaram abertos de um dia anterior.\n\n'
          '• Quem estava na água sai com horário ESTIMADO '
          '(entrada + ciclo de banho de ${vp.effectiveCycleMinutes} min).\n'
          '• Quem estava na fila é retirado.\n\n'
          'Cada encerramento fica registrado como ajuste manual '
          '"saída não registrada".',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('CANCELAR'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('ENCERRAR'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    final actor = _resolveActor(vp);
    final closed = await vp.closeStaleVisitsAudited(
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      placeId: context.read<PlaceProvider>().activeSessionPlaceId,
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('$closed grupo(s) encerrado(s) como estimado.')),
    );
  }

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
                    fontSize: 14,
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
    final activePlace = placeProvider.getPlace(
      placeProvider.activeSessionPlaceId ?? '',
    );
    final placeName =
        activePlace?.name ??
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
        provider.isGuestExclusiveMode
            ? 'Noite exclusiva de hóspedes · Limite: ${peopleCount(provider.poolCapacity)}'
            : 'Ciclo de Banho: ${provider.bathTimeMinutes}min'
                  '${provider.photoBufferMinutes > 0 ? ' (+${provider.photoBufferMinutes}min fotos)' : ''}'
                  ' · Limite: ${peopleCount(provider.poolCapacity)}',
      ),
      actions: [
        // GRAFO-PAY4: portaria verifica comprovantes de entrada vendidos
        // online — aresta do no TicketVerify, antes orfao total.
        HeaderActionButton(
          onPressed: () =>
              TicketVerifyScreen.openLocal(context, placeName: placeName),
          icon: Icons.qr_code_scanner,
          label: 'QR',
          color: JalapaoTheme.info,
          tooltip: 'Verificar ticket',
        ),
        // Venda em qualquer local (2026-12-14): bilhete avulso + comanda.
        if (activePlace != null) SalesActionButtons(place: activePlace),
        HeaderActionButton(
          onPressed: () => Navigator.of(
            context,
          ).push(MaterialPageRoute(builder: (_) => const PlaceVisitsScreen())),
          icon: Icons.people_rounded,
          label: 'Visitas',
          color: JalapaoTheme.info,
          tooltip: 'Rastreio de Visitantes',
        ),
        HeaderActionButton(
          onPressed: () => Navigator.of(context)
              .push(MaterialPageRoute(builder: (_) => const HistoryScreen())),
          icon: Icons.history,
          label: 'Hist.',
          color: JalapaoTheme.primaryDeep,
          tooltip: 'Histórico',
        ),
        // Registros do dia: corrigir pessoas / excluir lançamento errado.
        HeaderActionButton(
          onPressed: () {
            final id = placeProvider.activeSessionPlaceId;
            final place = id == null ? null : placeProvider.getPlace(id);
            if (place == null) return;
            Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => RecordsScreen(place: place)),
            );
          },
          icon: Icons.fact_check,
          label: 'Reg.',
          color: JalapaoTheme.primaryDeep,
          tooltip: 'Registros (corrigir / excluir)',
        ),
        HeaderActionButton(
          onPressed: () => _confirmChangeSession(placeProvider),
          icon: Icons.swap_horiz,
          label: 'Local',
          color: JalapaoTheme.textMuted,
          tooltip: 'Trocar local de monitoramento',
        ),
      ],
      // Gestor/Sync fixos fora da rolagem, como nas demais telas do
      // operador (#374): em retrato a barra estreita vira rolagem única
      // com chevron, sem ação sumida sem indicação.
      pinnedActions: [
        HeaderActionButton(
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
          icon: Icons.admin_panel_settings,
          label: 'Gestor',
          color: authService.isLoggedIn
              ? JalapaoTheme.ok
              : JalapaoTheme.textMuted,
          tooltip: authService.isLoggedIn
              ? 'Painel do Gestor (${authService.gestorName})'
              : 'Acesso do Gestor',
        ),
        const SizedBox(width: 4),
        SyncBadge(
          pending: provider.pendingOutboxCount,
          hasError: hasSyncError,
          noPlaces: placeProvider.approvedPlaces.isEmpty,
          lastSyncAt: provider.lastSyncAt,
          onTap: () async {
            HapticFeedback.selectionClick();
            await provider.forceSync();
            if (placeProvider.approvedPlaces.isEmpty) {
              await placeProvider.forceSync();
            }
          },
          tooltip: hasSyncError
              ? (provider.lastSyncError ??
                    placeProvider.lastSyncError ??
                    'Erro de sync')
              : (provider.pendingOutboxCount > 0
                    ? '${formatPendingOutboxLabel(provider.pendingOutboxCount)}'
                          ' · ${formatLastSyncLabel(provider.lastSyncAt)}'
                    : '${formatLastSyncLabel(provider.lastSyncAt)}'
                          ' · tocar para sincronizar'),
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
          child: Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 8,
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
              StatusPill(
                label:
                    '${queue.length} GRUPOS${queuePax > 0 ? ' · ${peopleCount(queuePax).toUpperCase()}' : ''}',
                color: JalapaoTheme.primaryDeep,
              ),
              if (queue.isNotEmpty) ...[
                const SizedBox(width: 10),
                // Operador da água: o turista fala o número do grupo.
                OutlinedButton.icon(
                  onPressed: () {
                    HapticFeedback.selectionClick();
                    _showLocateGroupDialog(provider);
                  },
                  icon: const Icon(Icons.search, size: 20),
                  label: const Text('LOCALIZAR Nº'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, JalapaoTheme.minTouch),
                    foregroundColor: JalapaoTheme.primaryDeep,
                  ),
                ),
              ],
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
                    estimateMinutes: provider.waitEstimateMinutes(index + 1),
                    clock: _clock,
                    onCallToWater: () {
                      HapticFeedback.lightImpact();
                      _showMoveToWaterDialog(queue[index]);
                    },
                    onRemove: () {
                      HapticFeedback.selectionClick();
                      _confirmRemoveFromQueue(provider, queue[index]);
                    },
                    onShowQr: () {
                      HapticFeedback.selectionClick();
                      _showQueueQrDialog(queue[index]);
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
        duration: const Duration(seconds: 30),
        action: SnackBarAction(
          label: 'DESFAZER',
          onPressed: () async {
            final ok = await provider.undoRemovalAudited(
              actorId: actor.actorId,
              actorRole: actor.actorRole,
              placeId: placeId,
            );
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(
                    ok
                        ? '$code restaurado na fila.'
                        : 'Janela de 30 s encerrada; remoção mantida.',
                  ),
                ),
              );
            }
          },
        ),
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

  /// Ajuste rápido do ritmo local — síntese #3: "capacidade E tempo de
  /// banho são por-local e mudam no dia (fila >10 → tempo cai p/ 10 min;
  /// sem fila → livre). Monitor ajusta ambos em ≤2 toques, sem gestor".
  /// Parâmetro operacional — sem evento auditável (não é cota legal).
  Future<void> _showCycleAdjustDialog(VisitProvider provider) async {
    int bath = provider.bathTimeMinutes;
    int buffer = provider.photoBufferMinutes;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          backgroundColor: JalapaoTheme.background,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'RITMO DO FERVEDOURO',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.displayMedium
                        ?.copyWith(color: JalapaoTheme.secondaryDeep),
                  ),
                  const SizedBox(height: 20),
                  _CycleStepper(
                    label: 'BANHO POR GRUPO',
                    value: bath,
                    unit: 'min',
                    step: 5,
                    min: 5,
                    max: 60,
                    color: JalapaoTheme.secondaryDeep,
                    onChanged: (v) => setDialogState(() => bath = v),
                  ),
                  const SizedBox(height: 16),
                  // Síntese #4 — ritual de fotos na entrada do poço é
                  // latência real que come o tempo de banho.
                  _CycleStepper(
                    label: 'FOTOS NA ENTRADA',
                    value: buffer,
                    unit: 'min',
                    step: 1,
                    min: 0,
                    max: 15,
                    color: JalapaoTheme.info,
                    onChanged: (v) => setDialogState(() => buffer = v),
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
                          onPressed: () {
                            HapticFeedback.mediumImpact();
                            provider.saveBathCycle(
                              bathTimeMinutes: bath,
                              photoBufferMinutes: buffer,
                            );
                            Navigator.pop(ctx);
                          },
                          style: ElevatedButton.styleFrom(
                            backgroundColor: JalapaoTheme.secondaryDeep,
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                          ),
                          child: const Text('SALVAR'),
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

  Widget _buildWaterColumn(VisitProvider provider, List<Visit> water) {
    final int occ = provider.currentOccupancy;
    final int cap = provider.poolCapacity;

    return Container(
      color: JalapaoTheme.secondary.withValues(alpha: 0.08),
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
                Expanded(
                  child: Wrap(
                    alignment: WrapAlignment.end,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    children: [
                      // Síntese #3 — ritmo (banho+fotos) ajustável pelo monitor.
                      IconButton(
                        tooltip: 'Ajustar ritmo (banho/fotos)',
                        onPressed: () => _showCycleAdjustDialog(provider),
                        icon: const Icon(
                          Icons.more_time,
                          color: JalapaoTheme.secondaryDeep,
                        ),
                      ),
                      // Síntese #11 + §1.5 — "noite exclusiva de hóspedes":
                      // regime livre sem cronômetro (fervedouro-pousada).
                      _GuestModeToggle(
                        enabled: provider.isGuestExclusiveMode,
                        onTap: () {
                          HapticFeedback.selectionClick();
                          provider.setGuestExclusiveMode(
                            !provider.isGuestExclusiveMode,
                          );
                        },
                      ),
                      OccupancyGaugePill(
                        occupancy: occ,
                        capacity: cap,
                        hint: 'segure p/ ajustar',
                        onLongPress: () => _showCapacityDialog(provider),
                      ),
                    ],
                  ),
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
                      bufferMinutes: provider.photoBufferMinutes,
                      guestMode: provider.isGuestExclusiveMode,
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
    required this.estimateMinutes,
    required this.clock,
    required this.onCallToWater,
    required this.onRemove,
    required this.onShowQr,
  });

  final Visit visit;
  final int position;

  /// Estimativa de espera em minutos (síntese #12 — "você é o grupo nº X /
  /// estimativa Y min" responde a pergunta que o monitor mais ouve).
  final int estimateMinutes;
  final ValueListenable<DateTime> clock;
  final VoidCallback onCallToWater;
  final VoidCallback onRemove;

  /// Long-press: QR `/fila/<token>` na tela para o turista fotografar —
  /// essencial sem impressora, util tambem quando o papel se perde.
  final VoidCallback onShowQr;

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
          onLongPress: onShowQr,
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
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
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
                            peopleCount(visit.paxQty),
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
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 0.3,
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
                                  final diff = now.difference(
                                    visit.arrivalTime,
                                  );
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
                                      Flexible(
                                        child: Text(
                                          text,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 14,
                                            color: JalapaoTheme.textMuted,
                                            fontWeight: FontWeight.w600,
                                            fontFeatures:
                                                JalapaoTheme.tabularFigures,
                                          ),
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
                                    Flexible(
                                      child: Text(
                                        visit.originCity!,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 14,
                                          color: JalapaoTheme.textMuted,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              if (estimateMinutes > 0)
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(
                                      Icons.hourglass_top,
                                      size: 14,
                                      color: JalapaoTheme.primaryDeep,
                                    ),
                                    const SizedBox(width: 4),
                                    Flexible(
                                      child: Text(
                                        '≈${estimateMinutes}min previstos',
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 14,
                                          color: JalapaoTheme.primaryDeep,
                                          fontWeight: FontWeight.w700,
                                          fontFeatures:
                                              JalapaoTheme.tabularFigures,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    // Affordance explícita ≥48dp: tocar chama o grupo para a água
                    Material(
                      key: Key('queue_call_water_${visit.id}'),
                      color: JalapaoTheme.secondaryDeep,
                      borderRadius: BorderRadius.circular(10),
                      child: InkWell(
                        onTap: onCallToWater,
                        borderRadius: BorderRadius.circular(10),
                        child: Container(
                          constraints: const BoxConstraints(
                            minWidth: JalapaoTheme.minTouch,
                            minHeight: JalapaoTheme.minTouch,
                          ),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 12,
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                'ÁGUA',
                                style: TextStyle(
                                  color: JalapaoTheme.onPrimary,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: 0.5,
                                ),
                              ),
                              SizedBox(width: 4),
                              Icon(
                                Icons.arrow_forward,
                                color: JalapaoTheme.onPrimary,
                                size: 18,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 48),
                    const Spacer(),
                    // Remoção isolada com alvo ≥48dp e >=48dp longe de ÁGUA (A01)
                    Container(
                      key: Key('queue_remove_${visit.id}'),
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
                        icon: const Icon(
                          Icons.close,
                          color: JalapaoTheme.danger,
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
    );
  }
}

/// Card de grupo na água — timer tabular de alto contraste sobre superfície limpa,
/// progresso do ciclo de banho e alerta inequívoco quando o tempo excede.
class _WaterCard extends StatelessWidget {
  const _WaterCard({
    required this.visit,
    required this.bathMinutes,
    required this.bufferMinutes,
    required this.guestMode,
    required this.clock,
    required this.onRelease,
  });

  final Visit visit;
  final int bathMinutes;

  /// Buffer de "fotos na entrada" antes do cronômetro de banho (síntese #4).
  final int bufferMinutes;

  /// Regime "noite exclusiva de hóspedes" — livre, sem cronômetro
  /// (síntese #11 + §1.5).
  final bool guestMode;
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
            : (info.isPhotoPhase
                  ? JalapaoTheme.info
                  : (info.isEndingSoon
                        ? JalapaoTheme.warn
                        : JalapaoTheme.secondaryDeep));

        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Material(
            color: JalapaoTheme.cardWater,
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
                                    peopleCount(visit.paxQty),
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                      color: JalapaoTheme.secondaryDeep,
                                      fontFeatures: JalapaoTheme.tabularFigures,
                                    ),
                                  ),
                                ),
                                if (info.isFree)
                                  const StatusPill(
                                    label: 'HÓSPEDES',
                                    color: JalapaoTheme.secondaryDeep,
                                    icon: Icons.nights_stay,
                                    solid: true,
                                  )
                                else if (info.isExpired)
                                  const StatusPill(
                                    label: 'CHAMAR SAÍDA',
                                    color: JalapaoTheme.danger,
                                    icon: Icons.notifications_active,
                                    solid: true,
                                  )
                                else if (info.isPhotoPhase)
                                  const StatusPill(
                                    label: 'FOTOS',
                                    color: JalapaoTheme.info,
                                    icon: Icons.photo_camera,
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
                                  fontSize: 14,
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
                                fontSize: info.isFree ? 18 : 26,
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
                          if (info.isFree) ...[
                            const SizedBox(height: 6),
                            const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.nights_stay,
                                  size: 16,
                                  color: JalapaoTheme.secondaryDeep,
                                ),
                                SizedBox(width: 4),
                                Text(
                                  'Janela de hóspedes',
                                  style: TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                    color: JalapaoTheme.secondaryDeep,
                                  ),
                                ),
                              ],
                            ),
                          ],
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
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      key: Key('water_register_exit_${visit.id}'),
                      onPressed: onRelease,
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size(
                          JalapaoTheme.minTouch,
                          JalapaoTheme.minTouch,
                        ),
                        backgroundColor: info.isExpired
                            ? JalapaoTheme.danger
                            : JalapaoTheme.secondaryDeep,
                        foregroundColor: JalapaoTheme.onPrimary,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      icon: const Icon(Icons.logout, size: 18),
                      label: const Text(
                        'Registrar saída',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  _TimerInfo _computeTimer(DateTime now) {
    // Regime exclusivo de hóspedes: livre, sem cronômetro (síntese #11).
    if (guestMode) {
      return const _TimerInfo(
        label: 'Sem grupo na água',
        progress: 0,
        isExpired: false,
        isEndingSoon: false,
        isFree: true,
      );
    }
    if (visit.entryTime == null) {
      return const _TimerInfo(
        label: '--:--',
        progress: 0,
        isExpired: false,
        isEndingSoon: false,
      );
    }
    final elapsed = now.difference(visit.entryTime!);
    // Síntese #4: buffer de fotos na entrada corre antes do banho.
    final bufferSeconds = bufferMinutes.clamp(0, 30) * 60;
    final totalSeconds =
        bufferSeconds + (bathMinutes > 0 ? bathMinutes * 60 : 1200);
    final total = Duration(seconds: totalSeconds);
    final remaining = total - elapsed;
    final progress = (elapsed.inSeconds / totalSeconds).clamp(0.0, 1.0);
    final inPhotoPhase = bufferSeconds > 0 && elapsed.inSeconds < bufferSeconds;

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
      isEndingSoon: !inPhotoPhase && remaining.inMinutes < 5,
      isPhotoPhase: inPhotoPhase,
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
            ? 'Tempo esgotado · liberar ${peopleCount(oldest.paxQty)}'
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
    this.isPhotoPhase = false,
    this.isFree = false,
  });

  final String label;
  final double progress;
  final bool isExpired;
  final bool isEndingSoon;

  /// Dentro do buffer de "fotos na entrada" (síntese #4).
  final bool isPhotoPhase;

  /// Regime "noite exclusiva de hóspedes" — sem cronômetro (síntese #11).
  final bool isFree;
}

/// Toggle compacto do regime exclusivo de hóspedes no cabeçalho da coluna
/// de água (síntese #11 — fervedouro-pousada 18h–8h só hóspedes).
class _GuestModeToggle extends StatelessWidget {
  const _GuestModeToggle({required this.enabled, required this.onTap});

  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: enabled
          ? 'Desligar modo hóspedes (volta o cronômetro)'
          : 'Ligar modo hóspedes exclusivo (livre, sem cronômetro)',
      child: Material(
        color: enabled ? JalapaoTheme.secondaryDeep : JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(10),
          child: Container(
            constraints: const BoxConstraints(
              minWidth: JalapaoTheme.minTouch,
              minHeight: JalapaoTheme.minTouch,
            ),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: JalapaoTheme.secondaryDeep, width: 1.5),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.nights_stay,
                  size: 16,
                  color: enabled
                      ? JalapaoTheme.onPrimary
                      : JalapaoTheme.secondaryDeep,
                ),
                const SizedBox(width: 5),
                Text(
                  'HÓSPEDES',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.4,
                    color: enabled
                        ? JalapaoTheme.onPrimary
                        : JalapaoTheme.secondaryDeep,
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

/// Stepper compacto ± de um parâmetro do ciclo (alvos ≥48dp).
class _CycleStepper extends StatelessWidget {
  const _CycleStepper({
    required this.label,
    required this.value,
    required this.unit,
    required this.step,
    required this.min,
    required this.max,
    required this.color,
    required this.onChanged,
  });

  final String label;
  final int value;
  final String unit;
  final int step;
  final int min;
  final int max;
  final Color color;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: JalapaoTheme.textPrimary,
              letterSpacing: 0.4,
            ),
          ),
        ),
        IconButton(
          tooltip: 'Diminuir',
          onPressed: value - step >= min ? () => onChanged(value - step) : null,
          icon: const Icon(Icons.remove_circle_outline),
          color: color,
        ),
        SizedBox(
          width: 64,
          child: Text(
            '$value$unit',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 19,
              fontWeight: FontWeight.w700,
              fontFeatures: JalapaoTheme.tabularFigures,
              color: color,
            ),
          ),
        ),
        IconButton(
          tooltip: 'Aumentar',
          onPressed: value + step <= max ? () => onChanged(value + step) : null,
          icon: const Icon(Icons.add_circle_outline),
          color: color,
        ),
      ],
    );
  }
}

/// Diálogo "Localizar grupo pelo número" — dono do próprio campo de texto
/// (descartado em [dispose], depois que a rota saiu da tela).
class _LocateGroupDialog extends StatefulWidget {
  final VisitProvider provider;

  const _LocateGroupDialog({required this.provider});

  @override
  State<_LocateGroupDialog> createState() => _LocateGroupDialogState();
}

class _LocateGroupDialogState extends State<_LocateGroupDialog> {
  final _controller = TextEditingController();
  List<Visit>? _matches;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _search() {
    final found = matchQueueByNumber(
      widget.provider.queueVisits,
      _controller.text,
    );
    if (found.length == 1) {
      Navigator.of(context).pop(found.single);
      return;
    }
    setState(() => _matches = found);
  }

  @override
  Widget build(BuildContext context) {
    final matches = _matches;
    return AlertDialog(
      title: const Text('Localizar grupo pelo número'),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _controller,
              autofocus: true,
              keyboardType: TextInputType.number,
              textInputAction: TextInputAction.search,
              style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w700),
              decoration: const InputDecoration(
                prefixText: 'G-',
                hintText: '012',
                helperText: 'Pergunte o número do grupo ao turista.',
              ),
              onSubmitted: (_) => _search(),
            ),
            if (matches != null && matches.isEmpty) ...[
              const SizedBox(height: 16),
              const Text(
                'Esse grupo não está na fila deste tablet. Se acabou de '
                'pagar na portaria, aguarde alguns segundos (os tablets '
                'sincronizam a cada 30 s) e tente de novo. Se já entrou '
                'na água, ele está na coluna ao lado.',
                style: TextStyle(fontSize: 15),
              ),
            ],
            if (matches != null && matches.length > 1) ...[
              const SizedBox(height: 12),
              for (final v in matches)
                ListTile(
                  title: Text('${v.groupName} · ${v.paxQty} pessoas'),
                  onTap: () => Navigator.of(context).pop(v),
                ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('FECHAR'),
        ),
        ElevatedButton(onPressed: _search, child: const Text('LOCALIZAR')),
      ],
    );
  }
}

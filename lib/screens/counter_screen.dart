import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/ephemeral_group_code.dart';
import '../models/manual_adjustment_event.dart';
import '../models/normative_capacity.dart';
import '../models/place.dart';
import '../models/place_visit.dart';
import '../providers/place_provider.dart';
import '../services/auth_service.dart';
import '../services/payments/entrance_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../services/visits/daily_counts.dart';
import '../theme/jalapao_theme.dart';
import '../theme/place_type_style.dart';
import '../widgets/origin_picker.dart';
import '../widgets/place_icon.dart';
import '../models/tourist_origin.dart';
import '../widgets/ephemeral_code_badge.dart';
import '../widgets/today_events_banner.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/entrance_charge_sheet.dart';
import '../widgets/manual_adjustment_dialog.dart';
import '../widgets/pax_selector.dart';
import '../widgets/place_sync_badge.dart';
import '../widgets/screen_header.dart';
import 'charges_today_screen.dart';
import 'gestor_login_screen.dart';
import 'menu_comanda_screen.dart';
import '../widgets/sales_actions.dart';
import 'records_screen.dart';
import 'ticket_verify_screen.dart';
import '../utils/brt.dart';
import '../services/device_session.dart';

/// Tela de monitoramento para cachoeira, praia_fluvial, barreira_controle,
/// atrativo_cultural e loja.
/// Grupos chegam juntos, entram em momentos distintos, saem juntos.
/// Registra: arrival_time, entry_time (opcional), exit_time via PlaceVisit.
class CounterScreen extends StatefulWidget {
  const CounterScreen({super.key});

  @override
  State<CounterScreen> createState() => _CounterScreenState();
}

class _CounterScreenState extends State<CounterScreen> {
  int _pendingPax = 1;
  bool _registering = false;

  String _fmt(DateTime? dt) {
    if (dt == null) return '--:--';
    return brtHm(dt); // horário de Brasília, qualquer fuso do aparelho
  }

  Future<void> _registerArrival(
    PlaceProvider pp,
    String placeId, {
    String? groupName,
    String? originCity,
    String? originsJson,
  }) async {
    setState(() => _registering = true);
    HapticFeedback.mediumImpact();
    final paxRegistered = _pendingPax;
    await pp.registerArrival(
      placeId: placeId,
      paxQty: _pendingPax,
      groupName: groupName,
      originCity: originCity,
      originsJson: originsJson,
    );
    if (!mounted) return;
    setState(() {
      _pendingPax = 1;
      _registering = false;
    });
    // PAY-8: cobranca de entrada opt-in — oferecida DEPOIS do registro,
    // nunca condicao nem bloqueio (Dec. 099/2026 art. 11 §2).
    final place = pp.getPlace(placeId);
    if (EntranceChargeService.shouldOffer(
          place,
          normativeEntries: pp.normativeCapacities,
        ) &&
        mounted) {
      // Post-frame: no frame do pop do dialogo de confirmacao o lookup de
      // MaterialLocalizations falha (elemento em transicao) — agendar para
      // o frame seguinte garante arvore estavel.
      final chargePlace = place!;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        unawaited(
          showEntranceChargeSheet(
            context,
            service: EntranceChargeService(
              api: PayApiClient(),
              pb: DeviceSession.client(),
            ),
            placeId: placeId,
            placeName: chargePlace.name,
            paxQty: paxRegistered,
          ),
        );
      });
    }
  }

  void _showRegisterDialog(PlaceProvider pp, String placeId) {
    // TextField gerencia seu próprio controller internamente; o valor
    // é capturado via onChanged para não vazar controllers no dialog.
    final nextCode = pp.nextGroupCode;
    var origins = <OriginShare>[];
    final suggestions = pp.frequentOrigins(placeId);
    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          backgroundColor: JalapaoTheme.background,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
          ),
          title: Text(
            'Confirmar chegada ($_pendingPax pessoa${_pendingPax > 1 ? 's' : ''})',
            style: const TextStyle(color: JalapaoTheme.textSync),
          ),
          content: SingleChildScrollView(
            child: SizedBox(
              width: 440,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  EphemeralCodeBadge(code: nextCode),
                  const SizedBox(height: 12),
                  OriginField(
                    totalPax: _pendingPax,
                    value: origins,
                    suggestions: suggestions,
                    onChanged: (v) => setD(() => origins = v),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text(
                'CANCELAR',
                style: TextStyle(color: JalapaoTheme.textMuted),
              ),
            ),
            ElevatedButton(
              onPressed: () {
                Navigator.pop(ctx);
                _registerArrival(
                  pp,
                  placeId,
                  originCity: TouristOrigins.summary(origins),
                  originsJson: TouristOrigins.encode(origins),
                );
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.primaryDeep,
              ),
              child: const Text('CONFIRMAR'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showRecountDialog(
    BuildContext context,
    PlaceProvider pp,
    Place place,
    int occupancy,
    int limit,
  ) async {
    final (actorId, actorRole) = _actor(context, pp);

    final submission = await showManualAdjustmentDialog(
      context: context,
      placeName: place.name,
      actorId: actorId,
      currentOccupancy: occupancy,
      currentCapacity: limit > 0 ? limit : 1,
      allowCapacityAdjustment: false,
      initialType: ManualAdjustmentType.occupancyRecount,
    );
    if (submission == null || !context.mounted) return;

    await pp.adjustPlaceOccupancy(
      place: place,
      newOccupancy: submission.newValue,
      reasonCategory: submission.reasonCategory,
      reason: submission.reason,
      actorId: actorId,
      actorRole: actorRole,
    );
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Recontagem manual registrada em log imutável.'),
        duration: Duration(seconds: 3),
      ),
    );
  }

  Future<void> _registerEntry(PlaceProvider pp, String visitId) async {
    HapticFeedback.lightImpact();
    await pp.registerEntry(visitId);
  }

  Future<void> _registerExit(PlaceProvider pp, PlaceVisit visit) async {
    HapticFeedback.mediumImpact();
    await pp.registerExit(visit.id);
    if (!mounted) return;
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.id,
    );
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text('Saída de $groupCode registrada.'),
          duration: const Duration(seconds: 6),
          action: SnackBarAction(
            label: 'Desfazer',
            onPressed: () => pp.undoExit(
              visit.id,
              reason: 'desfazer rápido na tela do posto',
            ),
          ),
        ),
      );
  }

  /// Menu de correcao do registro (long-press no card): edicao de dados ou
  /// remocao auditada. Erros de campo sao a norma — o custo de corrigir
  /// tem que ser menor que o custo de deixar o dado errado na pesquisa.
  void _showCorrectionMenu(PlaceProvider pp, PlaceVisit visit) {
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.id,
    );
    showDialog<void>(
      context: context,
      barrierLabel: 'Fechar',
      builder: (dialogContext) => AlertDialog(
        backgroundColor: JalapaoTheme.background,
        title: Text('Registro $groupCode'),
        content: Text(
          '${visit.paxQty} pessoa(s)'
          '${visit.originCity != null && visit.originCity!.isNotEmpty ? ' — ${visit.originCity}' : ''}\n'
          'O que precisa corrigir?',
        ),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(dialogContext);
              _showEditVisitDialog(pp, visit);
            },
            child: const Text('CORRIGIR DADOS'),
          ),
          TextButton(
            onPressed: () {
              Navigator.pop(dialogContext);
              _confirmCancelVisit(pp, visit, groupCode);
            },
            child: const Text(
              'REMOVER REGISTRO',
              style: TextStyle(color: JalapaoTheme.danger),
            ),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('VOLTAR'),
          ),
        ],
      ),
    );
  }

  void _showEditVisitDialog(PlaceProvider pp, PlaceVisit visit) {
    final paxController = TextEditingController(text: '${visit.paxQty}');
    var origins = TouristOrigins.decode(visit.originsJson);
    var pax = visit.paxQty;
    final legacy = origins.isEmpty ? (visit.originCity ?? '').trim() : '';
    final suggestions = pp.frequentOrigins(visit.placeId);
    showDialog<void>(
      context: context,
      barrierLabel: 'Fechar',
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setD) => AlertDialog(
          backgroundColor: JalapaoTheme.background,
          title: const Text('Corrigir dados'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: paxController,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Quantidade de pessoas',
                ),
                onChanged: (v) => setD(() {
                  pax = int.tryParse(v.trim()) ?? pax;
                  origins = TouristOrigins.scale(origins, pax);
                }),
              ),
              const SizedBox(height: 12),
              OriginField(
                totalPax: pax,
                value: origins,
                suggestions: suggestions,
                onChanged: (v) => setD(() => origins = v),
              ),
              if (legacy.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    'Anotado antes (texto livre): $legacy',
                    style: const TextStyle(
                      color: JalapaoTheme.textMuted,
                      fontSize: 14,
                    ),
                  ),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('CANCELAR'),
            ),
            ElevatedButton(
              onPressed: () async {
                final pax = int.tryParse(paxController.text.trim());
                if (pax == null || pax < 1) return;
                final messenger = ScaffoldMessenger.of(context);
                final fixed = TouristOrigins.scale(origins, pax);
                await pp.updateVisitDetails(
                  visit.id,
                  paxQty: pax,
                  originCity: fixed.isEmpty
                      ? null
                      : TouristOrigins.summary(fixed) ?? '',
                  originsJson: TouristOrigins.encode(fixed),
                );
                if (!dialogContext.mounted) return;
                Navigator.pop(dialogContext);
                messenger.showSnackBar(
                  const SnackBar(content: Text('Registro corrigido.')),
                );
              },
              child: const Text('SALVAR'),
            ),
          ],
        ),
      ),
    );
  }

  void _confirmCancelVisit(
    PlaceProvider pp,
    PlaceVisit visit,
    String groupCode,
  ) {
    final reasonController = TextEditingController();
    showDialog<void>(
      context: context,
      barrierLabel: 'Fechar',
      builder: (dialogContext) => AlertDialog(
        backgroundColor: JalapaoTheme.background,
        title: Text('Remover $groupCode?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'O registro sai das contagens mas fica guardado como '
              'cancelado — nada é apagado de verdade.',
            ),
            const SizedBox(height: 12),
            TextField(
              controller: reasonController,
              decoration: const InputDecoration(
                labelText: 'Motivo (opcional)',
                hintText: 'Ex.: registro duplicado, grupo desistiu…',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('VOLTAR'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: JalapaoTheme.danger,
              foregroundColor: JalapaoTheme.onPrimary,
            ),
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              final reason = reasonController.text.trim().isEmpty
                  ? 'sem motivo informado'
                  : reasonController.text.trim();
              await pp.cancelVisit(visit.id, reason);
              if (!dialogContext.mounted) return;
              Navigator.pop(dialogContext);
              messenger.showSnackBar(
                SnackBar(content: Text('$groupCode removido das contagens.')),
              );
            },
            child: const Text('REMOVER'),
          ),
        ],
      ),
    );
  }

  /// Quem age: gestor logado (com papel) ou o operador do tablet.
  (String, String) _actor(BuildContext context, PlaceProvider pp) {
    final authService = context.read<AuthService>();
    if (authService.isLoggedIn &&
        authService.gestorName != null &&
        authService.gestorName!.trim().isNotEmpty) {
      final rawRole = authService.pb.authStore.record?.data['role'] as String?;
      return (
        authService.gestorName!.trim(),
        const {'gestor', 'coordenador', 'admin', 'fiscal'}.contains(rawRole)
            ? rawRole!
            : 'gestor',
      );
    }
    final dev = pp.tabletId.isNotEmpty ? pp.tabletId : 'tablet-sem-id';
    return ('operador:$dev', 'operador');
  }

  /// Grupos esquecidos de dias anteriores (decisão 2026-12-11): aviso +
  /// encerramento estimado auditável, igual ao fervedouro.
  Widget _buildStaleBanner(
    BuildContext context,
    PlaceProvider pp,
    Place place,
  ) {
    final stale = pp.staleVisitsFor(place.id);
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
              style: TextButton.styleFrom(
                foregroundColor: JalapaoTheme.onPrimary,
              ),
              onPressed: () => _confirmCloseStale(context, pp, place, n, pax),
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

  Future<void> _confirmCloseStale(
    BuildContext context,
    PlaceProvider pp,
    Place place,
    int n,
    int pax,
  ) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Encerrar grupos antigos?'),
        content: Text(
          '$n grupo(s), $pax pessoa(s), ficaram abertos de um dia anterior.\n\n'
          'A saída é registrada com horário ESTIMADO (permanência típica '
          'do local) e cada encerramento fica como ajuste manual '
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
    if (ok != true || !context.mounted) return;
    final (actorId, actorRole) = _actor(context, pp);
    final closed = await pp.closeStalePlaceVisitsAudited(
      place,
      actorId: actorId,
      actorRole: actorRole,
    );
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('$closed grupo(s) encerrado(s) como estimado.')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pp = context.watch<PlaceProvider>();
    final placeId = pp.activeSessionPlaceId;
    if (placeId == null) return const SizedBox.shrink();

    final place = pp.getPlace(placeId);
    if (place == null) return const SizedBox.shrink();

    final allPlaceVisits = pp.visitsByPlace(placeId);
    final activeVisits =
        allPlaceVisits.where((v) => v.status == 'visiting').toList()
          ..sort((a, b) => a.arrivalTime.compareTo(b.arrivalTime));

    final now = DateTime.now();
    final todayExited = exitedToday(allPlaceVisits, now);

    final occupancy = activeVisits.fold<int>(0, (s, v) => s + v.paxQty);
    final todayTotal = paxToday(allPlaceVisits, now);

    final effectiveCap = pp.effectiveCapacityFor(place);

    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      body: SafeArea(
        child: Column(
          children: [
            _buildHeader(context, place, occupancy, effectiveCap),
            PendingOutboxBanner(
              pending: pp.pendingOutboxCount,
              onTap: () {
                HapticFeedback.selectionClick();
                pp.forceSync();
              },
            ),
            // EVT-1: programação do dia — churrasco, luau, trilha guiada
            TodayEventsBanner(placeId: place.id),
            _buildStaleBanner(context, pp, place),
            FieldDirectiveBanner(
              occupancy: occupancy,
              capacity: effectiveCap.instantaneousLimit,
            ),
            Expanded(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // ── Left panel: registro (320dp p/ alvos confortáveis c/ luva) ──
                  SizedBox(
                    width: 320,
                    child: _buildRegisterPanel(
                      pp,
                      placeId,
                      todayTotal,
                      occupancy,
                      place,
                      effectiveCap,
                    ),
                  ),
                  Container(
                    width: 1.5,
                    color: JalapaoTheme.outline.withValues(alpha: 0.6),
                  ),
                  // ── Right panel: grupos no local ───────
                  Expanded(
                    child: _buildVisitList(pp, activeVisits, todayExited),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader(
    BuildContext context,
    Place place,
    int occupancy,
    EffectiveCapacity effectiveCap,
  ) {
    final limit = effectiveCap.instantaneousLimit;
    final dailySegment = effectiveCap.dailyQuota != null
        ? ' · COTA ${effectiveCap.dailyQuota}/DIA'
        : '';
    return ScreenHeader(
      leading: Padding(
        padding: const EdgeInsets.only(right: 12),
        child: PlaceIcon(place: place, size: 48),
      ),
      title: Text(place.name),
      subtitle: Text(
        '${PlaceTypeStyle.label(place.type).toUpperCase()} · LIMITE ${limit > 0 ? '$limit ${PlaceTypeStyle.unitLabel(place.type)}' : 'LIVRE'}$dailySegment',
      ),
      center: OccupancyGaugePill(
        occupancy: occupancy,
        capacity: limit,
        hint: 'segure p/ ajustar',
        onLongPress: () => _showRecountDialog(
          context,
          context.read<PlaceProvider>(),
          place,
          occupancy,
          limit,
        ),
      ),
      actions: [
        // GRAFO-PAY4: verificacao de tickets na portaria.
        HeaderActionButton(
          onPressed: () =>
              TicketVerifyScreen.openLocal(context, placeName: place.name),
          icon: Icons.qr_code_scanner,
          label: 'QR',
          color: JalapaoTheme.info,
          tooltip: 'Verificar ticket',
        ),
        // Venda avulsa de bilhete em qualquer local (2026-12-14).
        SalesActionButtons(place: place, showComanda: false),
        // GRAFO-PAY5: todo tipo que roteia para o balcao (loja, cachoeira,
        // cultural, praia) pode vender pelo catalogo — agua,
        // artesanato, lanche. Incondicional: aresta nunca e fantasma.
        HeaderActionButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) =>
                  MenuComandaScreen(placeId: place.id, placeName: place.name),
            ),
          ),
          icon: Icons.restaurant_menu,
          label: 'Menu',
          color: JalapaoTheme.secondaryDeep,
          tooltip: 'Comanda / Cardápio',
        ),
        // F3: cobranças do dia — revê e reexibe o ticket de entrada paga.
        HeaderActionButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) =>
                  ChargesTodayScreen(placeId: place.id, placeName: place.name),
            ),
          ),
          icon: Icons.receipt_long,
          label: 'Caixa',
          color: JalapaoTheme.primaryDeep,
          tooltip: 'Cobranças de hoje',
        ),
        // Registros do dia: corrigir / desfazer saída / cancelar.
        HeaderActionButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => RecordsScreen(place: place)),
          ),
          icon: Icons.fact_check,
          label: 'Reg.',
          color: JalapaoTheme.primaryDeep,
          tooltip: 'Registros (corrigir / cancelar)',
        ),
        Consumer<AuthService>(
          builder: (context, authService, _) => HeaderActionButton(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const GestorLoginScreen()),
            ),
            icon: Icons.admin_panel_settings,
            label: 'Gestor',
            color: authService.isLoggedIn
                ? JalapaoTheme.ok
                : JalapaoTheme.textMuted,
            tooltip: 'Gestor',
          ),
        ),
        HeaderActionButton(
          onPressed: () => _confirmChangeSession(context),
          icon: Icons.swap_horiz,
          label: 'Local',
          color: JalapaoTheme.textMuted,
          tooltip: 'Trocar local',
        ),
        const SizedBox(width: 4),
        const PlaceSyncBadge(),
      ],
    );
  }

  Widget _buildRegisterPanel(
    PlaceProvider pp,
    String placeId,
    int todayTotal,
    int occupancy,
    Place place,
    EffectiveCapacity effectiveCap,
  ) {
    final limit = effectiveCap.instantaneousLimit;
    final double? pressure = limit > 0 ? todayTotal / limit : null;

    // CTA fixo no rodapé — fora do scroll para nunca sair da dobra
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'REGISTRAR CHEGADA',
                  style: TextStyle(
                    color: JalapaoTheme.primaryDeep,
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 1.0,
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 16,
                  ),
                  decoration: BoxDecoration(
                    color: JalapaoTheme.surface,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: JalapaoTheme.outline.withValues(alpha: 0.6),
                      width: 1.5,
                    ),
                  ),
                  child: PaxSelector(
                    maxPax: limit > 0 ? limit : 30,
                    selectedCount: _pendingPax,
                    activeColor: JalapaoTheme.ok,
                    label: 'Pessoas no grupo',
                    onChanged: (v) => setState(() => _pendingPax = v),
                  ),
                ),
                const SizedBox(height: 16),
                // Cartão de pressão diária / giro (Sarigiannidis 2024/2025)
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: JalapaoTheme.surfaceMuted,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: JalapaoTheme.outline.withValues(alpha: 0.45),
                      width: 1.5,
                    ),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'HOJE',
                              style: TextStyle(
                                color: JalapaoTheme.textMuted,
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                letterSpacing: 1.0,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              effectiveCap.dailyQuota != null
                                  ? '$todayTotal / ${effectiveCap.dailyQuota}'
                                  : '$todayTotal visitantes',
                              style: const TextStyle(
                                color: JalapaoTheme.textPrimary,
                                fontSize: 20,
                                fontWeight: FontWeight.w700,
                                fontFeatures: JalapaoTheme.tabularFigures,
                              ),
                            ),
                            if (effectiveCap.isFromNormativeTable) ...[
                              const SizedBox(height: 2),
                              Text(
                                effectiveCap.statusLabel,
                                style: const TextStyle(
                                  color: JalapaoTheme.textMuted,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      if (pressure != null) ...[
                        const SizedBox(width: 8),
                        Flexible(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              const Text(
                                'VISITAS ÷ CAPACIDADE',
                                textAlign: TextAlign.right,
                                style: TextStyle(
                                  color: JalapaoTheme.textMuted,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: 0.6,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${pressure.toStringAsFixed(1).replaceAll('.', ',')}×',
                                style: const TextStyle(
                                  color: JalapaoTheme.secondaryDeep,
                                  fontSize: 20,
                                  fontWeight: FontWeight.w700,
                                  fontFeatures: JalapaoTheme.tabularFigures,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        // CTA sempre visível — fixo no rodapé do painel
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
          child: SizedBox(
            width: double.infinity,
            height: 60,
            child: ElevatedButton.icon(
              onPressed: _registering
                  ? null
                  : () => _showRegisterDialog(pp, placeId),
              icon: const Icon(Icons.add_circle_outline, size: 24),
              label: Text(
                'CHEGOU — $_pendingPax pessoa${_pendingPax > 1 ? "s" : ""}',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.primaryDeep,
                foregroundColor: JalapaoTheme.onPrimary,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildVisitList(
    PlaceProvider pp,
    List<PlaceVisit> active,
    List<PlaceVisit> exited,
  ) {
    if (active.isEmpty && exited.isEmpty) {
      return const FieldEmptyState(
        icon: Icons.groups_outlined,
        title: 'Nenhum grupo registrado',
        subtitle: 'Selecione a quantidade à esquerda e toque em CHEGOU.',
        color: JalapaoTheme.primaryDeep,
      );
    }

    final waiting = active.where((v) => v.entryTime == null).toList();
    final inside = active.where((v) => v.entryTime != null).toList();

    return ListView(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      children: [
        if (waiting.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: JalapaoTheme.cardQueue.withValues(alpha: 0.45),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: JalapaoTheme.primaryDeep.withValues(alpha: 0.35),
                width: 1.5,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _sectionLabel('NA FILA / CHEGARAM (${waiting.length})'),
                const SizedBox(height: 10),
                ...waiting.map(
                  (v) => _VisitTile(
                    visit: v,
                    fmt: _fmt,
                    onEntry: () => _registerEntry(pp, v.id),
                    onExit: null,
                    onCorrect: () => _showCorrectionMenu(pp, v),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
        ],
        if (inside.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: JalapaoTheme.secondary.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: JalapaoTheme.secondaryDeep.withValues(alpha: 0.35),
                width: 1.5,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _sectionLabel('NO LOCAL (${inside.length})'),
                const SizedBox(height: 10),
                ...inside.map(
                  (v) => _VisitTile(
                    visit: v,
                    fmt: _fmt,
                    onEntry: null,
                    onExit: () => _registerExit(pp, v),
                    onCorrect: () => _showCorrectionMenu(pp, v),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
        ],
        if (exited.isNotEmpty) ...[
          _sectionLabel('SAÍRAM HOJE (${exited.length})'),
          const SizedBox(height: 10),
          ...exited
              .take(20)
              .map(
                (v) => _VisitTile(
                  visit: v,
                  fmt: _fmt,
                  onEntry: null,
                  onExit: null,
                  onCorrect: () => _showCorrectionMenu(pp, v),
                ),
              ),
        ],
        if (active.isNotEmpty || exited.isNotEmpty) ...[
          const SizedBox(height: 8),
          const Center(
            child: Text(
              'Toque longo num registro para corrigir ou remover',
              style: TextStyle(color: JalapaoTheme.textMuted, fontSize: 14),
            ),
          ),
        ],
      ],
    );
  }

  Widget _sectionLabel(String text) {
    return Text(
      text,
      style: const TextStyle(
        color: JalapaoTheme.textMuted,
        fontSize: 14,
        fontWeight: FontWeight.w700,
        letterSpacing: 1.0,
      ),
    );
  }

  Future<void> _confirmChangeSession(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: JalapaoTheme.background,
        title: const Text('Trocar local?'),
        content: const Text(
          'Dados locais são mantidos. Você será redirecionado para a seleção de local.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text(
              'Cancelar',
              style: TextStyle(color: JalapaoTheme.textPrimary),
            ),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text(
              'Trocar',
              style: TextStyle(color: JalapaoTheme.danger),
            ),
          ),
        ],
      ),
    );
    if (confirmed == true && context.mounted) {
      await context.read<PlaceProvider>().clearActiveSession();
    }
  }
}

class _VisitTile extends StatelessWidget {
  const _VisitTile({
    required this.visit,
    required this.fmt,
    required this.onEntry,
    required this.onExit,
    this.onCorrect,
  });

  final PlaceVisit visit;
  final String Function(DateTime?) fmt;
  final VoidCallback? onEntry;
  final VoidCallback? onExit;

  /// Long-press abre o menu de correcao (editar dados / remover registro) —
  /// gesto descoberto pela dica no rodape da lista, nao compete com os
  /// botoes de acao porque fica no corpo do card.
  final VoidCallback? onCorrect;

  @override
  Widget build(BuildContext context) {
    final isExited = visit.status == 'exited';
    final hasEntry = visit.entryTime != null;
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.id,
    );
    final hasOrigin = visit.originCity != null && visit.originCity!.isNotEmpty;
    final accent = isExited
        ? JalapaoTheme.textMuted
        : (hasEntry ? JalapaoTheme.ok : JalapaoTheme.info);

    return GestureDetector(
      onLongPress: onCorrect,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: isExited ? JalapaoTheme.surfaceMuted : JalapaoTheme.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isExited
                ? JalapaoTheme.outline.withValues(alpha: 0.45)
                : accent.withValues(alpha: 0.7),
            width: isExited ? 1.5 : 2,
          ),
        ),
        child: Row(
          children: [
            // Pax badge
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: accent.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: accent, width: 1.5),
              ),
              alignment: Alignment.center,
              child: Text(
                '${visit.paxQty}',
                style: TextStyle(
                  color: accent,
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
            ),
            const SizedBox(width: 14),
            // Identidade + linha do tempo
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          groupCode,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: isExited
                                ? JalapaoTheme.textMuted
                                : JalapaoTheme.textPrimary,
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            fontFeatures: JalapaoTheme.tabularFigures,
                          ),
                        ),
                      ),
                      if (hasOrigin) ...[
                        const SizedBox(width: 8),
                        // Origem mista pode ser longa: encolhe com
                        // reticências em vez de estourar a linha.
                        Flexible(
                          flex: 2,
                          child: Text(
                            '· ${visit.originCity!}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: JalapaoTheme.textMuted,
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                      if (!isExited) ...[
                        const SizedBox(width: 8),
                        StatusPill(
                          label: hasEntry ? 'NO ATRATIVO' : 'CHEGOU',
                          color: accent,
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 12,
                    runSpacing: 4,
                    children: [
                      _timeChip(
                        Icons.login,
                        'Chegada',
                        fmt(visit.arrivalTime),
                        JalapaoTheme.textMuted,
                      ),
                      if (hasEntry)
                        _timeChip(
                          Icons.directions_walk,
                          'Entrou',
                          fmt(visit.entryTime),
                          JalapaoTheme.secondaryDeep,
                        ),
                      if (isExited)
                        _timeChip(
                          Icons.logout,
                          'Saiu',
                          fmt(visit.exitTime),
                          JalapaoTheme.textMuted,
                        ),
                      if (!isExited &&
                          visit.waitMinutes != null &&
                          visit.waitMinutes! > 0)
                        _timeChip(
                          Icons.hourglass_bottom,
                          'Espera',
                          '${visit.waitMinutes}min',
                          JalapaoTheme.warn,
                        ),
                    ],
                  ),
                ],
              ),
            ),
            // Ações táteis ≥48dp com Material ripple, em áreas distintas (A07/A02)
            if (!isExited) ...[
              if (onEntry != null) ...[
                const SizedBox(width: 8),
                _actionBtn(
                  icon: Icons.directions_walk,
                  label: 'ENTROU',
                  color: JalapaoTheme.info,
                  solid: true,
                  onTap: onEntry!,
                ),
              ],
              if (onExit != null) ...[
                const SizedBox(width: 8),
                _actionBtn(
                  key: Key('counter_register_exit_${visit.id}'),
                  icon: Icons.logout,
                  label: 'Registrar saída',
                  color: JalapaoTheme.secondaryDeep,
                  solid: true,
                  onTap: onExit!,
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }

  Widget _timeChip(IconData icon, String label, String time, Color color) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: color),
        const SizedBox(width: 4),
        Text(
          '$label $time',
          style: TextStyle(
            color: color,
            fontSize: 14,
            fontWeight: FontWeight.w600,
            fontFeatures: JalapaoTheme.tabularFigures,
          ),
        ),
      ],
    );
  }

  Widget _actionBtn({
    Key? key,
    required IconData icon,
    required String label,
    required Color color,
    required bool solid,
    required VoidCallback onTap,
  }) {
    return Material(
      key: key,
      color: solid ? color : JalapaoTheme.surface,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Container(
          constraints: const BoxConstraints(
            minWidth: 96,
            minHeight: JalapaoTheme.minTouch,
          ),
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: color, width: 2),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: 18,
                color: solid ? JalapaoTheme.onPrimary : color,
              ),
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  color: solid ? JalapaoTheme.onPrimary : color,
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.4,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

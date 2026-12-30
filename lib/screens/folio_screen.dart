/// Contas da estadia (folio) e cozinha no tablet do operador.
///
/// Aba **Contas**: folios abertos/elegíveis por seleção em lista —
/// nunca digitar número de quarto (spec §1.4) — com saldo derivado,
/// estadias no local sem conta (abertura de recuperação §6.1) e
/// contas encerradas recentes p/ consultar o extrato.
/// Aba **Cozinha**: covers por serviço com `toPrepare` (confirmados,
/// §1.6) e ações confirmar/servir/cancelar (§6.8).
///
/// Tudo offline-first pelos comandos existentes (outbox); estados de
/// sync ficam visíveis no cabeçalho e na faixa de pendências.
library;

import 'package:material_ui/material_ui.dart';

import '../models/folio.dart';
import '../services/folio/folio_operator.dart';
import '../theme/jalapao_theme.dart';
import '../utils/brt.dart';
import 'folio_detail_screen.dart';
import '../utils/folio_labels.dart';
import '../utils/people_text.dart';
import '../widgets/folio_widgets.dart';

class FolioScreen extends StatefulWidget {
  const FolioScreen({
    super.key,
    required this.operator,
    required this.placeId,
    required this.placeName,
  });

  final FolioOperator operator;
  final String placeId;
  final String placeName;

  @override
  State<FolioScreen> createState() => _FolioScreenState();
}

class _FolioScreenState extends State<FolioScreen> {
  int _tab = 0;
  bool _kitchenTomorrow = false;

  FolioOperator get _operator => widget.operator;

  @override
  void dispose() {
    // A tela é dona da fachada (criada na navegação); o detalhe
    // empilhado compartilha a mesma instância.
    widget.operator.detachFromUpstream();
    super.dispose();
  }

  String get _kitchenDate {
    final today = brtToday();
    final day = _kitchenTomorrow ? today.add(const Duration(days: 1)) : today;
    return civilDayKey(day);
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _operator,
      builder: (context, _) {
        return Scaffold(
          backgroundColor: JalapaoTheme.background,
          appBar: FolioHeader(
            title: _tab == 0 ? 'Contas da estadia' : 'Cozinha',
            subtitle: widget.placeName,
            operator: _operator,
          ),
          body: SafeArea(
            top: false,
            child: Column(
              children: [
                FolioSyncStrip(operator: _operator),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                  child: SegmentedButton<int>(
                    segments: const [
                      ButtonSegment(
                        value: 0,
                        icon: Icon(Icons.account_balance_wallet_outlined),
                        label: Text('Contas'),
                      ),
                      ButtonSegment(
                        value: 1,
                        icon: Icon(Icons.restaurant),
                        label: Text('Cozinha'),
                      ),
                    ],
                    selected: {_tab},
                    onSelectionChanged: (selection) =>
                        setState(() => _tab = selection.first),
                  ),
                ),
                Expanded(
                  child: _tab == 0
                      ? _accountsTab(context)
                      : _kitchenTab(context),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  // ── Contas ──────────────────────────────────────────────────────────

  Widget _accountsTab(BuildContext context) {
    final entries = _operator.entriesForPlace(widget.placeId);
    final open = entries.where((e) => e.folio.isOpen).toList();
    final closed = entries.where((e) => !e.folio.isOpen).toList();
    final withoutFolio = _operator.staysWithoutFolio(widget.placeId);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            const Expanded(
              child: Text(
                'Contas abertas',
                style: TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.textPrimary,
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            FolioActionButton(
              key: const Key('folio_open_agency'),
              label: 'Conta de agência',
              icon: Icons.business_outlined,
              color: JalapaoTheme.info,
              onPressed: () => _showOpenAgency(context),
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (open.isEmpty)
          const Text(
            'Nenhuma conta aberta neste local. A conta nasce no '
            'check-in da estadia; se não nasceu, abra pela lista '
            'abaixo.',
            style: TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textMuted,
              fontSize: 16,
            ),
          )
        else
          for (final entry in open) ...[
            _entryTile(context, entry),
            const SizedBox(height: 8),
          ],
        if (withoutFolio.isNotEmpty) ...[
          const SizedBox(height: 16),
          const Text(
            'Estadias no local sem conta',
            style: TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textPrimary,
              fontSize: 20,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          for (final stay in withoutFolio) ...[
            Card(
              color: JalapaoTheme.surface,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Código G-### inteiro, sem truncar em retrato.
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text(
                              stay.stay.stayCode ??
                                  stay.stay.tableLabel ??
                                  'Estadia no local',
                              softWrap: false,
                              style: const TextStyle(
                                fontFamily: JalapaoTheme.fontFamily,
                                color: JalapaoTheme.textPrimary,
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          Text(
                            [
                              if (stay.stay.stayCode != null &&
                                  stay.stay.tableLabel != null)
                                stay.stay.tableLabel!,
                              if (stay.paxQty != null)
                                peopleCount(stay.paxQty!),
                              'sem conta aberta neste tablet',
                            ].join(' · '),
                            style: const TextStyle(
                              fontFamily: JalapaoTheme.fontFamily,
                              color: JalapaoTheme.textMuted,
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                    FolioActionButton(
                      key: Key('folio_open_stay_${stay.stay.reservationRef}'),
                      label: 'Abrir conta',
                      icon: Icons.lock_open,
                      filled: true,
                      color: JalapaoTheme.ok,
                      onPressed: () => _showOpenStay(context, stay),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),
          ],
        ],
        if (closed.isNotEmpty) ...[
          const SizedBox(height: 16),
          const Text(
            'Encerradas recentes',
            style: TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textPrimary,
              fontSize: 20,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          for (final entry in closed) ...[
            _entryTile(context, entry),
            const SizedBox(height: 8),
          ],
        ],
      ],
    );
  }

  Widget _entryTile(BuildContext context, FolioListEntry entry) {
    final folio = entry.folio;
    final details = [
      folio.kind == FolioKind.agency ? 'Agência' : 'Estadia',
      if (folio.subfolios.isNotEmpty) 'subcontas ${folio.subfolios.join(', ')}',
      if (entry.openOrders > 0)
        entry.openOrders == 1
            ? '1 pedido aberto'
            : '${entry.openOrders} pedidos abertos',
      if (entry.ineligibleReason != null) entry.ineligibleReason!,
    ].join(' · ');
    return Card(
      color: JalapaoTheme.surface,
      child: Semantics(
        button: true,
        label:
            'Conta ${folioDisplayName(folio, stayCode: entry.stayCode)}, '
            'saldo ${formatBrlCents(entry.balanceCents)}, '
            '${folioStateLabel(folio.state)}',
        child: InkWell(
          key: Key('folio_entry_${folio.folioRef}'),
          borderRadius: BorderRadius.circular(12),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => FolioDetailScreen(
                operator: _operator,
                folioRef: folio.folioRef,
                placeName: widget.placeName,
              ),
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(
                          folioDisplayName(folio, stayCode: entry.stayCode),
                          softWrap: false,
                          style: const TextStyle(
                            fontFamily: JalapaoTheme.fontFamily,
                            color: JalapaoTheme.textPrimary,
                            fontSize: 19,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        details,
                        style: TextStyle(
                          fontFamily: JalapaoTheme.fontFamily,
                          color: entry.ineligibleReason != null
                              ? JalapaoTheme.warn
                              : JalapaoTheme.textMuted,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      formatBrlCents(entry.balanceCents),
                      style: TextStyle(
                        fontFamily: JalapaoTheme.fontFamily,
                        color: entry.balanceCents > 0
                            ? JalapaoTheme.primaryDeep
                            : JalapaoTheme.ok,
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        fontFeatures: JalapaoTheme.tabularFigures,
                      ),
                    ),
                    const SizedBox(height: 4),
                    FolioStateChip.folio(folio.state),
                  ],
                ),
                const SizedBox(width: 4),
                const Icon(Icons.chevron_right, color: JalapaoTheme.textMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showOpenStay(
    BuildContext context,
    StayWithoutFolio stay,
  ) async {
    var subfolioCount = 0;
    final confirmed = await showDialog<bool>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setState) => AlertDialog(
          backgroundColor: JalapaoTheme.background,
          title: Text(
            'Abrir conta — '
            '${stay.stay.stayCode ?? stay.stay.tableLabel ?? 'estadia no local'}',
          ),
          content: SizedBox(
            width: 420,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Subcontas separam extras por hóspede (H-1, H-2…). '
                  'Sem subconta, tudo vai p/ conta principal.',
                ),
                const SizedBox(height: 16),
                FolioQtyStepper(
                  value: subfolioCount,
                  min: 0,
                  max: 12,
                  label: 'Subcontas',
                  onChanged: (v) => setState(() => subfolioCount = v),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('CANCELAR'),
            ),
            FilledButton(
              key: const Key('folio_open_stay_confirm'),
              onPressed: () => Navigator.pop(dialogContext, true),
              child: const Text('ABRIR CONTA'),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || !context.mounted) return;
    await runFolioCommand(
      context,
      () async => _operator.openStayFolio(stay, subfolioCount: subfolioCount),
      successMessage: 'Conta aberta.',
    );
  }

  Future<void> _showOpenAgency(BuildContext context) async {
    final agencyRef = TextEditingController();
    final period = TextEditingController(text: FolioOperator.currentPeriod());
    final confirmed = await showDialog<bool>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setState) => AlertDialog(
          backgroundColor: JalapaoTheme.background,
          title: const Text('Conta de agência'),
          content: SizedBox(
            width: 420,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Conta corrente da agência parceira, liquidada em '
                  'lote no fim do período.',
                ),
                const SizedBox(height: 16),
                TextField(
                  key: const Key('folio_agency_ref'),
                  controller: agencyRef,
                  decoration: const InputDecoration(
                    labelText: 'Referência da agência',
                    hintText: 'Ex.: agencia-rio-novo',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (_) => setState(() {}),
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('folio_agency_period'),
                  controller: period,
                  decoration: const InputDecoration(
                    labelText: 'Período (AAAA-MM)',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (_) => setState(() {}),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('CANCELAR'),
            ),
            FilledButton(
              key: const Key('folio_open_agency_confirm'),
              onPressed:
                  agencyRef.text.trim().isEmpty ||
                      !RegExp(r'^\d{4}-\d{2}$').hasMatch(period.text.trim())
                  ? null
                  : () => Navigator.pop(dialogContext, true),
              child: const Text('ABRIR'),
            ),
          ],
        ),
      ),
    );
    final ref = agencyRef.text;
    final per = period.text.trim();
    // Controllers vivem até a animação de saída do diálogo terminar.
    if (confirmed != true || !context.mounted) return;
    await runFolioCommand(
      context,
      () async => _operator.openAgencyFolio(
        placeId: widget.placeId,
        agencyRef: ref,
        period: per,
      ),
      successMessage: 'Conta de agência aberta.',
    );
  }

  // ── Cozinha ─────────────────────────────────────────────────────────

  Widget _kitchenTab(BuildContext context) {
    final summaries = _operator.kitchenForDay(
      placeId: widget.placeId,
      serviceDate: _kitchenDate,
    );
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Pedidos de $_kitchenDate',
                style: const TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.textPrimary,
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            ChoiceChip(
              key: const Key('folio_kitchen_today'),
              label: const Text('Hoje'),
              selected: !_kitchenTomorrow,
              onSelected: (_) => setState(() => _kitchenTomorrow = false),
            ),
            const SizedBox(width: 8),
            ChoiceChip(
              key: const Key('folio_kitchen_tomorrow'),
              label: const Text('Amanhã'),
              selected: _kitchenTomorrow,
              onSelected: (_) => setState(() => _kitchenTomorrow = true),
            ),
          ],
        ),
        const SizedBox(height: 4),
        const Text(
          'A preparar = pratos confirmados. Pedido novo entra pela '
          'conta da estadia (aba Contas).',
          style: TextStyle(
            fontFamily: JalapaoTheme.fontFamily,
            color: JalapaoTheme.textMuted,
            fontSize: 15,
            fontWeight: FontWeight.w600,
          ),
        ),
        for (final summary in summaries) ...[
          const SizedBox(height: 16),
          _kitchenService(context, summary),
        ],
      ],
    );
  }

  Widget _kitchenService(BuildContext context, KitchenServiceSummary summary) {
    final covers = summary.covers;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Card(
          color: JalapaoTheme.surface,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        mealServiceLabel(summary.service),
                        style: const TextStyle(
                          fontFamily: JalapaoTheme.fontFamily,
                          color: JalapaoTheme.textPrimary,
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        'Encomendas até ${brtHm(summary.cutoffAt)} · '
                        'pedidos ${covers.placed} · servidos '
                        '${covers.fulfilled} · cancelados '
                        '${covers.cancelled}',
                        style: const TextStyle(
                          fontFamily: JalapaoTheme.fontFamily,
                          color: JalapaoTheme.textMuted,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          fontFeatures: JalapaoTheme.tabularFigures,
                        ),
                      ),
                    ],
                  ),
                ),
                Column(
                  children: [
                    Text(
                      '${covers.toPrepare}',
                      key: Key(
                        'folio_kitchen_to_prepare_${summary.service.name}',
                      ),
                      style: const TextStyle(
                        fontFamily: JalapaoTheme.fontFamily,
                        color: JalapaoTheme.ok,
                        fontSize: 40,
                        fontWeight: FontWeight.w700,
                        fontFeatures: JalapaoTheme.tabularFigures,
                      ),
                    ),
                    const Text(
                      'a preparar',
                      style: TextStyle(
                        fontFamily: JalapaoTheme.fontFamily,
                        color: JalapaoTheme.textMuted,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        if (summary.orders.isEmpty)
          Text(
            'Nenhum pedido de ${mealServiceLabel(summary.service).toLowerCase()} '
            'neste dia.',
            style: const TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textMuted,
              fontSize: 15,
            ),
          )
        else
          for (final order in summary.orders) ...[
            FolioOrderTile(
              operator: _operator,
              order: order,
              folioName: () {
                final folio = _operator.folioByRef(order.folioRef);
                return folio == null
                    ? null
                    : folioDisplayName(
                        folio,
                        stayCode: _operator.stayCodeFor(folio),
                      );
              }(),
            ),
            const SizedBox(height: 8),
          ],
      ],
    );
  }
}

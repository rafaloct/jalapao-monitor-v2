/// Extrato e ações de uma conta de estadia (folio) no tablet.
///
/// Saldo derivado sempre visível (§1.3 — charges menos parcelas
/// settled do acerto), lançamento por seleção de tipo/valor/subconta
/// (§6.4), estorno com motivo (§6.5), pedido de refeição (§6.7),
/// fechamento com acerto real (§6.2/§5: total, parcial ou misto
/// dinheiro+PIX+cartão, agência faturada pendente) e extrato
/// numerado série `F` imprimível (§10).
library;

import 'package:material_ui/material_ui.dart';

import '../models/folio.dart';
import '../models/payment.dart';
import '../services/folio/folio_operator.dart';
import '../theme/jalapao_theme.dart';
import '../utils/brt.dart';
import '../utils/folio_labels.dart';
import '../widgets/folio_widgets.dart';

class FolioDetailScreen extends StatelessWidget {
  const FolioDetailScreen({
    super.key,
    required this.operator,
    required this.folioRef,
    required this.placeName,
  });

  final FolioOperator operator;
  final String folioRef;
  final String placeName;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: operator,
      builder: (context, _) {
        final folio = operator.folioByRef(folioRef);
        return Scaffold(
          backgroundColor: JalapaoTheme.background,
          appBar: FolioHeader(
            title: folio == null
                ? 'Conta'
                : 'Conta ${folioDisplayName(folio, stayCode: operator.stayCodeFor(folio))}',
            subtitle: placeName,
            operator: operator,
          ),
          body: SafeArea(
            top: false,
            child: folio == null
                ? const Center(
                    child: Text(
                      'Conta não encontrada neste tablet. Sincronize e '
                      'volte à lista.',
                    ),
                  )
                : Column(
                    children: [
                      FolioSyncStrip(operator: operator),
                      Expanded(child: _body(context, folio)),
                    ],
                  ),
          ),
        );
      },
    );
  }

  Widget _body(BuildContext context, GuestFolio folio) {
    final balance = operator.balanceCents(folio.folioRef);
    final statement = operator.statement(folio.folioRef);
    final orders = operator.ordersForFolio(folio.folioRef);
    final subtotals = operator.subfolioTotals(folio.folioRef);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _balanceCard(context, folio, balance, subtotals),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (folio.isOpen) ...[
              FolioActionButton(
                key: const Key('folio_post_charge'),
                label: 'Lançar consumo',
                icon: Icons.add_shopping_cart,
                filled: true,
                onPressed: () => _showPostCharge(context, folio, balance),
              ),
              FolioActionButton(
                key: const Key('folio_place_order'),
                label: 'Pedir refeição',
                icon: Icons.restaurant_menu,
                color: JalapaoTheme.secondaryDeep,
                onPressed: () => _showPlaceOrder(context, folio),
              ),
              FolioActionButton(
                key: const Key('folio_close'),
                label: 'Fechar conta',
                icon: Icons.point_of_sale,
                color: JalapaoTheme.textPrimary,
                onPressed: () => _showClose(context, folio, balance),
              ),
              if (operator.isCoordinator)
                FolioActionButton(
                  key: const Key('folio_add_subfolio'),
                  label: 'Nova subconta',
                  icon: Icons.person_add_outlined,
                  color: JalapaoTheme.info,
                  onPressed: () => runFolioCommand(
                    context,
                    () async => operator.addSubfolio(folio),
                    successMessage: 'Subconta criada.',
                  ),
                ),
            ],
            if (operator.canPrintStatement)
              FolioActionButton(
                key: const Key('folio_print_statement'),
                label: 'Imprimir extrato',
                icon: Icons.print_outlined,
                color: JalapaoTheme.secondaryDeep,
                onPressed: () => _printStatement(context, folio),
              ),
          ],
        ),
        const SizedBox(height: 20),
        const Text(
          'Extrato',
          style: TextStyle(
            fontFamily: JalapaoTheme.fontFamily,
            color: JalapaoTheme.textPrimary,
            fontSize: 20,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        if (statement.isEmpty)
          const Text(
            'Nenhum lançamento nesta conta ainda.',
            style: TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textMuted,
              fontSize: 16,
            ),
          )
        else
          for (final charge in statement) ...[
            _chargeTile(context, folio, charge),
            const SizedBox(height: 8),
          ],
        if (operator.paymentsForFolio(folio.folioRef).isNotEmpty) ...[
          const SizedBox(height: 12),
          const Text(
            'Acerto (pagamentos)',
            style: TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textPrimary,
              fontSize: 20,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          for (final payment in operator.paymentsForFolio(folio.folioRef)) ...[
            _paymentTile(context, folio, payment),
            const SizedBox(height: 8),
          ],
        ],
        if (orders.isNotEmpty) ...[
          const SizedBox(height: 12),
          const Text(
            'Pedidos de refeição',
            style: TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textPrimary,
              fontSize: 20,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          for (final order in orders) ...[
            FolioOrderTile(operator: operator, order: order),
            const SizedBox(height: 8),
          ],
        ],
      ],
    );
  }

  Widget _balanceCard(
    BuildContext context,
    GuestFolio folio,
    int balance,
    Map<String?, int> subtotals,
  ) {
    return Card(
      color: JalapaoTheme.surface,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    folioDisplayName(
                      folio,
                      stayCode: operator.stayCodeFor(folio),
                    ),
                    style: const TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: JalapaoTheme.textPrimary,
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                FolioStateChip.folio(folio.state),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Saldo ${formatBrlCents(balance)}',
              key: const Key('folio_balance'),
              style: TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: balance > 0 ? JalapaoTheme.primaryDeep : JalapaoTheme.ok,
                fontSize: 32,
                fontWeight: FontWeight.w700,
                fontFeatures: JalapaoTheme.tabularFigures,
              ),
            ),
            Text(
              folio.kind == FolioKind.agency
                  ? 'Conta de agência — liquidação em lote no período.'
                  : 'Saldo derivado dos lançamentos — nunca digitado.',
              style: const TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: JalapaoTheme.textMuted,
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (folio.creditLimitCents != null) ...[
              const SizedBox(height: 4),
              Text(
                'Limite de crédito: ${formatBrlCents(folio.creditLimitCents!)}',
                style: const TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.warn,
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
            if (folio.subfolios.isNotEmpty) ...[
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  _subtotalChip('Principal', subtotals[null] ?? 0),
                  for (final sub in folio.subfolios)
                    _subtotalChip(sub, subtotals[sub] ?? 0),
                ],
              ),
            ],
            if (folio.state == FolioState.transferred) ...[
              const SizedBox(height: 12),
              const Text(
                'Lançamentos transferidos para a conta da agência — '
                'o saldo desta conta encerrou sem acerto direto.',
                style: TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.info,
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
            if (folio.state == FolioState.closedUnpaid) ...[
              const SizedBox(height: 12),
              const Text(
                'Fechada sem acerto — saldo continua devido e aparece '
                'no fechamento do dia.',
                style: TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.danger,
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _subtotalChip(String label, int cents) {
    return Container(
      constraints: const BoxConstraints(minHeight: 36),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: JalapaoTheme.surfaceMuted,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Text(
        '$label · ${formatBrlCents(cents)}',
        style: const TextStyle(
          fontFamily: JalapaoTheme.fontFamily,
          color: JalapaoTheme.textPrimary,
          fontSize: 15,
          fontWeight: FontWeight.w700,
          fontFeatures: JalapaoTheme.tabularFigures,
        ),
      ),
    );
  }

  Widget _chargeTile(
    BuildContext context,
    GuestFolio folio,
    FolioCharge charge,
  ) {
    final voided = !charge.isPosted;
    final details = [
      chargeKindLabel(charge.kind),
      '${charge.qty} × ${formatBrlCents(charge.unitAmountCents)}',
      charge.serviceDate,
      brtHm(charge.postedAt),
      chargeSourceLabel(charge.source),
      charge.subfolioRef ?? 'Principal',
    ].join(' · ');
    return Card(
      color: JalapaoTheme.surface,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    charge.label,
                    style: TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: voided
                          ? JalapaoTheme.textMuted
                          : JalapaoTheme.textPrimary,
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                      decoration: voided ? TextDecoration.lineThrough : null,
                    ),
                  ),
                ),
                Text(
                  formatBrlCents(charge.amountCents),
                  style: TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: voided
                        ? JalapaoTheme.textMuted
                        : JalapaoTheme.textPrimary,
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                    fontFeatures: JalapaoTheme.tabularFigures,
                    decoration: voided ? TextDecoration.lineThrough : null,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              details,
              style: const TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: JalapaoTheme.textMuted,
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (voided) ...[
              const SizedBox(height: 6),
              Row(
                children: [
                  const Icon(Icons.undo, color: JalapaoTheme.danger, size: 18),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Estornado${charge.voidReason == null ? '' : ': ${charge.voidReason}'}',
                      style: const TextStyle(
                        fontFamily: JalapaoTheme.fontFamily,
                        color: JalapaoTheme.danger,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
            ] else if (folio.isOpen) ...[
              const SizedBox(height: 8),
              FolioActionButton(
                key: Key('folio_void_${charge.chargeRef}'),
                label: 'Estornar',
                icon: Icons.undo,
                color: JalapaoTheme.danger,
                onPressed: () => _voidCharge(context, charge),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _paymentTile(BuildContext context, GuestFolio folio, Payment payment) {
    final pending = payment.isAuthorized;
    final refunded = payment.refundedAmountCents > 0;
    return Card(
      color: JalapaoTheme.surface,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  pending ? Icons.schedule : Icons.payments_outlined,
                  color: pending ? JalapaoTheme.warn : JalapaoTheme.ok,
                  size: 22,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    paymentMethodLabel(payment.methodRef),
                    style: const TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: JalapaoTheme.textPrimary,
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Text(
                  '-${formatBrlCents(payment.amountCents)}',
                  style: const TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: JalapaoTheme.textPrimary,
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                    fontFeatures: JalapaoTheme.tabularFigures,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              '${paymentStateLabel(payment.state)} · '
              '${brtHm(payment.authorizedAt)}'
              '${refunded ? ' · estornado ${formatBrlCents(payment.refundedAmountCents)}' : ''}',
              style: TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: pending ? JalapaoTheme.warn : JalapaoTheme.textMuted,
                fontSize: 14,
                fontWeight: FontWeight.w700,
              ),
            ),
            if (pending && folio.isOpen) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  FolioActionButton(
                    key: Key('folio_payment_confirm_${payment.paymentRef}'),
                    label: 'Confirmar recebimento',
                    icon: Icons.check_circle_outline,
                    filled: true,
                    color: JalapaoTheme.ok,
                    onPressed: () => runFolioCommand(
                      context,
                      () async => operator.confirmPayment(payment),
                      successMessage:
                          'Recebimento confirmado — saldo atualizado.',
                    ),
                  ),
                  FolioActionButton(
                    key: Key('folio_payment_void_${payment.paymentRef}'),
                    label: 'Cancelar parcela',
                    icon: Icons.cancel_outlined,
                    color: JalapaoTheme.danger,
                    onPressed: () => _voidPayment(context, payment),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _voidPayment(BuildContext context, Payment payment) async {
    final reason = await showFolioReasonDialog(
      context,
      title: 'Cancelar parcela pendente?',
      hint: 'Ex.: agência desistiu do faturamento',
      confirmLabel: 'CANCELAR PARCELA',
      intro:
          '${paymentMethodLabel(payment.methodRef)} · '
          '${formatBrlCents(payment.amountCents)}\n'
          'A parcela continua no extrato como cancelada — nada se apaga.',
    );
    if (reason == null || !context.mounted) return;
    await runFolioCommand(
      context,
      () async => operator.voidPayment(payment, reason: reason),
      successMessage: 'Parcela cancelada.',
    );
  }

  Future<void> _printStatement(BuildContext context, GuestFolio folio) async {
    String? number;
    final ok = await runFolioCommand(context, () async {
      number = await operator.printStatement(folio, placeName: placeName);
    });
    if (ok && context.mounted) {
      folioSnack(
        context,
        'Extrato $number emitido — impressão na fila da impressora.',
      );
    }
  }

  Future<void> _voidCharge(BuildContext context, FolioCharge charge) async {
    final reason = await showFolioReasonDialog(
      context,
      title: 'Estornar lançamento?',
      hint: 'Ex.: lançado na conta errada',
      confirmLabel: 'ESTORNAR',
      intro:
          '${charge.label} · ${formatBrlCents(charge.amountCents)}\n'
          'O lançamento continua no extrato como estornado — nada se apaga.',
    );
    if (reason == null || !context.mounted) return;
    await runFolioCommand(
      context,
      () async => operator.voidCharge(charge: charge, reason: reason),
      successMessage: 'Lançamento estornado.',
    );
  }

  Future<void> _showPostCharge(
    BuildContext context,
    GuestFolio folio,
    int balance,
  ) async {
    final draft = await showDialog<_ChargeDraft>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (_) => _PostChargeDialog(
        operator: operator,
        folio: folio,
        balanceCents: balance,
      ),
    );
    if (draft == null || !context.mounted) return;
    await runFolioCommand(
      context,
      () async => operator.postCharge(
        folio: folio,
        kind: draft.kind,
        label: draft.label,
        qty: draft.qty,
        unitAmountCents: draft.unitAmountCents,
        subfolioRef: draft.subfolioRef,
      ),
      successMessage:
          'Lançado ${formatBrlCents(draft.qty * draft.unitAmountCents)} '
          'em ${folioDisplayName(folio, stayCode: operator.stayCodeFor(folio))}.',
    );
  }

  Future<void> _showPlaceOrder(BuildContext context, GuestFolio folio) async {
    final draft = await showDialog<_OrderDraft>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (_) => _PlaceOrderDialog(operator: operator, folio: folio),
    );
    if (draft == null || !context.mounted) return;
    await runFolioCommand(
      context,
      () async => operator.placeOrder(
        folio: folio,
        service: draft.service,
        serviceDate: draft.serviceDate,
        covers: draft.covers,
        itemLabel: draft.itemLabel,
        unitAmountCents: draft.unitAmountCents,
        notes: draft.notes,
      ),
      successMessage:
          'Pedido registrado — a cozinha confirma os pratos na tela '
          'Cozinha.',
    );
  }

  Future<void> _showClose(
    BuildContext context,
    GuestFolio folio,
    int balance,
  ) async {
    await showDialog<void>(
      context: context,
      barrierLabel: 'Cancelar',
      builder: (_) => _CloseFolioDialog(
        operator: operator,
        folio: folio,
        balanceCents: balance,
      ),
    );
  }
}

class _ChargeDraft {
  const _ChargeDraft({
    required this.kind,
    required this.label,
    required this.qty,
    required this.unitAmountCents,
    this.subfolioRef,
  });

  final ChargeKind kind;
  final String label;
  final int qty;
  final int unitAmountCents;
  final String? subfolioRef;
}

/// Lançamento em ≤3 toques quando o catálogo do dia existir (§6.4);
/// aqui tipo + descrição + valor, com saldo projetado visível.
class _PostChargeDialog extends StatefulWidget {
  const _PostChargeDialog({
    required this.operator,
    required this.folio,
    required this.balanceCents,
  });

  final FolioOperator operator;
  final GuestFolio folio;
  final int balanceCents;

  @override
  State<_PostChargeDialog> createState() => _PostChargeDialogState();
}

class _PostChargeDialogState extends State<_PostChargeDialog> {
  ChargeKind _kind = ChargeKind.product;
  int _qty = 1;
  String? _subfolioRef;
  final _label = TextEditingController();
  final _amount = TextEditingController();

  /// Valor veio do cardápio (editável) e ainda não foi mexido à mão.
  bool _amountFromMenu = false;
  String? _menuItemName;

  /// Pré-preenche o preço do cardápio p/ o tipo escolhido (ex.:
  /// Jantar R\$ 50) sem sobrescrever valor digitado pelo operador.
  Future<void> _prefillFromMenu() async {
    if (_amount.text.trim().isNotEmpty && !_amountFromMenu) return;
    final item = await widget.operator.menuItemFor(
      placeId: widget.folio.placeId,
      label: chargeKindLabel(_kind),
    );
    if (!mounted || item == null) return;
    if (_amount.text.trim().isNotEmpty && !_amountFromMenu) return;
    setState(() {
      _amount.text = brlInputText(item.priceCents);
      _amountFromMenu = true;
      _menuItemName = item.name;
      if (_label.text.trim().isEmpty ||
          _label.text.trim() == chargeKindLabel(_kind)) {
        _label.text = item.name;
      }
    });
  }

  @override
  void dispose() {
    _label.dispose();
    _amount.dispose();
    super.dispose();
  }

  int? get _unitCents => parseBrlCents(_amount.text);
  bool get _valid =>
      _label.text.trim().isNotEmpty &&
      _label.text.trim().length <= 80 &&
      _unitCents != null;

  @override
  Widget build(BuildContext context) {
    final unit = _unitCents ?? 0;
    final total = _qty * unit;
    return AlertDialog(
      backgroundColor: JalapaoTheme.background,
      title: Text(
        'Lançar em ${folioDisplayName(widget.folio, stayCode: widget.operator.stayCodeFor(widget.folio))}',
      ),
      content: SizedBox(
        width: 520,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final kind in ChargeKind.values)
                    ChoiceChip(
                      key: Key('folio_kind_${kind.name}'),
                      label: Text(chargeKindLabel(kind)),
                      selected: _kind == kind,
                      onSelected: (_) {
                        setState(() {
                          _kind = kind;
                          if (_label.text.trim().isEmpty) {
                            _label.text = chargeKindLabel(kind);
                          }
                        });
                        _prefillFromMenu();
                      },
                    ),
                ],
              ),
              const SizedBox(height: 16),
              TextField(
                key: const Key('folio_charge_label'),
                controller: _label,
                maxLength: 80,
                decoration: const InputDecoration(
                  labelText: 'Item (como aparece no extrato)',
                  hintText: 'Ex.: Cerveja 600ml',
                  border: OutlineInputBorder(),
                ),
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      key: const Key('folio_charge_amount'),
                      controller: _amount,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      decoration: InputDecoration(
                        labelText: 'Valor unitário (R\$)',
                        hintText: '0,00 = incluso no pacote',
                        helperText: _amountFromMenu
                            ? 'Preço do cardápio'
                                  '${_menuItemName == null ? '' : ' ($_menuItemName)'}'
                                  ' — pode editar.'
                            : null,
                        border: const OutlineInputBorder(),
                      ),
                      onChanged: (_) => setState(() {
                        _amountFromMenu = false;
                        _menuItemName = null;
                      }),
                    ),
                  ),
                  const SizedBox(width: 16),
                  FolioQtyStepper(
                    value: _qty,
                    label: 'Qtd.',
                    onChanged: (v) => setState(() => _qty = v),
                  ),
                ],
              ),
              if (widget.folio.subfolios.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text(
                  'Subconta',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    ChoiceChip(
                      key: const Key('folio_subfolio_principal'),
                      label: const Text('Principal'),
                      selected: _subfolioRef == null,
                      onSelected: (_) => setState(() => _subfolioRef = null),
                    ),
                    for (final sub in widget.folio.subfolios)
                      ChoiceChip(
                        key: Key('folio_subfolio_$sub'),
                        label: Text(sub),
                        selected: _subfolioRef == sub,
                        onSelected: (_) => setState(() => _subfolioRef = sub),
                      ),
                  ],
                ),
              ],
              const SizedBox(height: 16),
              Text(
                'Total do lançamento: ${formatBrlCents(total)} · '
                'Saldo depois: '
                '${formatBrlCents(widget.balanceCents + total)}',
                key: const Key('folio_charge_preview'),
                style: const TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.textPrimary,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('CANCELAR'),
        ),
        FilledButton(
          key: const Key('folio_charge_confirm'),
          onPressed: _valid
              ? () => Navigator.pop(
                  context,
                  _ChargeDraft(
                    kind: _kind,
                    label: _label.text.trim(),
                    qty: _qty,
                    unitAmountCents: _unitCents!,
                    subfolioRef: _subfolioRef,
                  ),
                )
              : null,
          child: const Text('LANÇAR'),
        ),
      ],
    );
  }
}

class _OrderDraft {
  const _OrderDraft({
    required this.service,
    required this.serviceDate,
    required this.covers,
    this.itemLabel,
    this.unitAmountCents,
    this.notes,
  });

  final MealService service;
  final String serviceDate;
  final int covers;
  final String? itemLabel;
  final int? unitAmountCents;
  final String? notes;
}

class _PlaceOrderDialog extends StatefulWidget {
  const _PlaceOrderDialog({required this.operator, required this.folio});

  final FolioOperator operator;
  final GuestFolio folio;

  @override
  State<_PlaceOrderDialog> createState() => _PlaceOrderDialogState();
}

class _PlaceOrderDialogState extends State<_PlaceOrderDialog> {
  MealService _service = MealService.dinner;
  bool _amountFromMenu = false;
  String? _menuItemName;

  @override
  void initState() {
    super.initState();
    _prefillFromMenu();
  }

  /// Pré-preenche o preço do cardápio p/ o serviço (ex.: Jantar
  /// R\$ 50), editável e sem sobrescrever valor digitado.
  Future<void> _prefillFromMenu() async {
    if (_amount.text.trim().isNotEmpty && !_amountFromMenu) return;
    final item = await widget.operator.menuItemFor(
      placeId: widget.folio.placeId,
      label: mealServiceLabel(_service),
    );
    if (!mounted || item == null) return;
    if (_amount.text.trim().isNotEmpty && !_amountFromMenu) return;
    setState(() {
      _amount.text = brlInputText(item.priceCents);
      _amountFromMenu = true;
      _menuItemName = item.name;
      if (_item.text.trim().isEmpty) _item.text = item.name;
    });
  }

  bool _tomorrow = false;
  int _covers = 2;
  final _item = TextEditingController();
  final _amount = TextEditingController();
  final _notes = TextEditingController();

  @override
  void dispose() {
    _item.dispose();
    _amount.dispose();
    _notes.dispose();
    super.dispose();
  }

  String get _serviceDate {
    final today = brtToday();
    final day = _tomorrow ? today.add(const Duration(days: 1)) : today;
    return civilDayKey(day);
  }

  bool get _valid =>
      _amount.text.trim().isEmpty || parseBrlCents(_amount.text) != null;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: JalapaoTheme.background,
      title: const Text('Pedir refeição'),
      content: SizedBox(
        width: 520,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final service in MealService.values)
                    ChoiceChip(
                      key: Key('folio_service_${service.name}'),
                      label: Text(mealServiceLabel(service)),
                      selected: _service == service,
                      onSelected: (_) {
                        setState(() => _service = service);
                        _prefillFromMenu();
                      },
                    ),
                  ChoiceChip(
                    key: const Key('folio_order_today'),
                    label: const Text('Hoje'),
                    selected: !_tomorrow,
                    onSelected: (_) => setState(() => _tomorrow = false),
                  ),
                  ChoiceChip(
                    key: const Key('folio_order_tomorrow'),
                    label: const Text('Amanhã'),
                    selected: _tomorrow,
                    onSelected: (_) => setState(() => _tomorrow = true),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                'Encomenda até as 16:00 (horário limite do local) · '
                'serviço em $_serviceDate',
                style: const TextStyle(
                  color: JalapaoTheme.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 16),
              FolioQtyStepper(
                value: _covers,
                label: 'Pratos',
                onChanged: (v) => setState(() => _covers = v),
              ),
              const SizedBox(height: 12),
              TextField(
                key: const Key('folio_order_item'),
                controller: _item,
                maxLength: 80,
                decoration: const InputDecoration(
                  labelText: 'Menu do dia (opcional)',
                  hintText: 'Ex.: Jantar — frango caipira',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                key: const Key('folio_order_amount'),
                controller: _amount,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: InputDecoration(
                  labelText: 'Valor por prato (R\$, opcional)',
                  hintText: 'Vazio/0 = incluso no pacote',
                  helperText: _amountFromMenu
                      ? 'Preço do cardápio'
                            '${_menuItemName == null ? '' : ' ($_menuItemName)'}'
                            ' — pode editar.'
                      : null,
                  border: const OutlineInputBorder(),
                ),
                onChanged: (_) => setState(() {
                  _amountFromMenu = false;
                  _menuItemName = null;
                }),
              ),
              const SizedBox(height: 12),
              TextField(
                key: const Key('folio_order_notes'),
                controller: _notes,
                maxLength: 200,
                decoration: const InputDecoration(
                  labelText: 'Recado p/ cozinha (opcional)',
                  hintText: 'Ex.: 1 vegetariano',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('CANCELAR'),
        ),
        FilledButton(
          key: const Key('folio_order_confirm_place'),
          onPressed: _valid
              ? () => Navigator.pop(
                  context,
                  _OrderDraft(
                    service: _service,
                    serviceDate: _serviceDate,
                    covers: _covers,
                    itemLabel: _item.text,
                    unitAmountCents: _amount.text.trim().isEmpty
                        ? null
                        : parseBrlCents(_amount.text),
                    notes: _notes.text,
                  ),
                )
              : null,
          child: const Text('PEDIR'),
        ),
      ],
    );
  }
}

/// Fechamento com acerto real (§6.2/§5): parcela total/parcial/mista
/// (dinheiro, PIX, cartão) registra `payment` ligado à conta e abate
/// o saldo derivado na hora — parcial mantém a conta aberta com o
/// saldo restante, a parcela que zera liquida (`settled`). Agência
/// faturada nasce pendente e não abate. Sem acerto exige motivo;
/// transferência p/ agência é do gerente.
class _CloseFolioDialog extends StatefulWidget {
  const _CloseFolioDialog({
    required this.operator,
    required this.folio,
    required this.balanceCents,
  });

  final FolioOperator operator;
  final GuestFolio folio;
  final int balanceCents;

  @override
  State<_CloseFolioDialog> createState() => _CloseFolioDialogState();
}

class _CloseFolioDialogState extends State<_CloseFolioDialog> {
  /// Métodos oferecidos: chave da tela → `pm_*` do catálogo (inc. 4).
  /// Conta de agência só liquida no canal de agência (§5).
  static const _stayMethods = {
    'dinheiro': ('Dinheiro', 'pm_dinheiro'),
    'pix': ('PIX', 'pm_pix'),
    'cartao_debito': ('Cartão débito', 'pm_cartao_debito'),
    'cartao_credito': ('Cartão crédito', 'pm_cartao_credito'),
    'agencia': ('Agência faturada', 'pm_conta_agencia'),
  };
  static const _agencyMethods = {
    'agencia': ('Agência faturada (lote)', 'pm_conta_agencia'),
  };

  late String _method = widget.folio.kind == FolioKind.agency
      ? 'agencia'
      : 'dinheiro';
  late int _balance = widget.balanceCents;
  late final _amount = TextEditingController(text: _formatAmount(_balance));
  final _reason = TextEditingController();
  GuestFolio? _agencyFolio;
  bool _busy = false;

  static String _formatAmount(int cents) =>
      (cents / 100).toStringAsFixed(2).replaceAll('.', ',');

  Map<String, (String, String)> get _methods =>
      widget.folio.kind == FolioKind.agency ? _agencyMethods : _stayMethods;

  int? get _amountCents => parseBrlCents(_amount.text);
  bool get _amountValid {
    final cents = _amountCents;
    return cents != null && cents >= 1 && cents <= _balance;
  }

  @override
  void dispose() {
    _amount.dispose();
    _reason.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action, String message) async {
    setState(() => _busy = true);
    final ok = await runFolioCommand(context, action, successMessage: message);
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) Navigator.pop(context);
  }

  /// Registra a parcela e reage ao saldo derivado resultante: zerou →
  /// conta liquidada, fecha o diálogo; parcial → diálogo continua com
  /// o saldo restante p/ próxima parcela do misto; faturada pendente →
  /// fecha o diálogo sem fingir acerto (saldo continua devido).
  Future<void> _settle() async {
    final cents = _amountCents;
    if (cents == null) return;
    setState(() => _busy = true);
    try {
      final result = await widget.operator.settle(
        folio: widget.folio,
        methodRef: _methods[_method]!.$2,
        amountCents: cents,
      );
      if (!mounted) return;
      if (result.payment.isAuthorized) {
        folioSnack(
          context,
          'Parcela faturada registrada como pendente — o saldo de '
          '${formatBrlCents(result.balanceCents)} só abate quando o '
          'recebimento for confirmado no extrato.',
        );
        Navigator.pop(context);
      } else if (result.folioSettled) {
        folioSnack(context, 'Conta acertada — saldo zerado.');
        Navigator.pop(context);
      } else {
        setState(() {
          _balance = result.balanceCents;
          _amount.text = _formatAmount(_balance);
          _busy = false;
        });
        folioSnack(
          context,
          'Parcela registrada. Saldo restante '
          '${formatBrlCents(_balance)} — conta continua aberta.',
        );
      }
    } on FolioConflict catch (conflict) {
      if (!mounted) return;
      setState(() => _busy = false);
      folioSnack(context, folioConflictMessage(conflict));
    } on PaymentConflict catch (conflict) {
      if (!mounted) return;
      setState(() => _busy = false);
      folioSnack(context, paymentConflictMessage(conflict));
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
      folioSnack(
        context,
        'Não foi possível registrar o acerto. Tente de novo.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final folio = widget.folio;
    final balance = _balance;
    final agencies = widget.operator.openAgencyFolios(folio.placeId);
    final pending = widget.operator.pendingPaymentsCents(folio.folioRef);
    return AlertDialog(
      backgroundColor: JalapaoTheme.background,
      title: Text(
        'Fechar conta ${folioDisplayName(folio, stayCode: widget.operator.stayCodeFor(folio))}',
      ),
      content: SizedBox(
        width: 560,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Saldo ${formatBrlCents(balance)}',
                style: const TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.textPrimary,
                  fontSize: 26,
                  fontWeight: FontWeight.w700,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
              if (pending > 0) ...[
                const SizedBox(height: 4),
                Text(
                  'Faturado pendente de confirmação: '
                  '${formatBrlCents(pending)} (não abate o saldo).',
                  style: const TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: JalapaoTheme.warn,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
              const SizedBox(height: 16),
              if (balance <= 0) ...[
                const Text(
                  'Saldo zerado: a conta fecha como acertada.',
                  style: TextStyle(fontSize: 16),
                ),
                const SizedBox(height: 12),
                FolioActionButton(
                  key: const Key('folio_close_settled'),
                  label: 'Fechar como acertada',
                  icon: Icons.check_circle,
                  filled: true,
                  color: JalapaoTheme.ok,
                  onPressed: _busy
                      ? null
                      : () => _run(
                          () async => widget.operator.closeFolio(folio),
                          'Conta fechada como acertada.',
                        ),
                ),
              ] else ...[
                const Text(
                  'Acerto (pagamento)',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final method in _methods.entries)
                      ChoiceChip(
                        key: Key('folio_settle_method_${method.key}'),
                        label: Text(method.value.$1),
                        selected: _method == method.key,
                        onSelected: _busy
                            ? null
                            : (_) => setState(() => _method = method.key),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('folio_settle_amount'),
                  controller: _amount,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: const InputDecoration(
                    labelText: 'Valor do acerto (R\$)',
                    helperText:
                        'Total fecha a conta; parcial mantém aberta '
                        'com o saldo restante (misto = várias parcelas).',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (_) => setState(() {}),
                ),
                if (!_amountValid) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Informe um valor entre R\$ 0,01 e '
                    '${formatBrlCents(balance)}.',
                    style: const TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: JalapaoTheme.danger,
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
                if (_method == 'agencia') ...[
                  const SizedBox(height: 8),
                  const Text(
                    'Agência faturada entra como pendente: não abate o '
                    'saldo nem fecha a conta até o recebimento ser '
                    'confirmado no extrato.',
                    style: TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: JalapaoTheme.warn,
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                FolioActionButton(
                  key: const Key('folio_settle_confirm'),
                  label: _method == 'agencia'
                      ? 'Registrar faturamento (pendente)'
                      : _amountCents == balance
                      ? 'Registrar acerto e fechar'
                      : 'Registrar parcela',
                  icon: Icons.point_of_sale,
                  filled: true,
                  color: JalapaoTheme.ok,
                  onPressed: _busy || !_amountValid ? null : _settle,
                ),
                if (folio.kind == FolioKind.stay) ...[
                  const SizedBox(height: 20),
                  const Text(
                    'Transferir p/ agência',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  if (!widget.operator.isManager)
                    const Text(
                      'Transferência exige gestor neste tablet.',
                      style: TextStyle(color: JalapaoTheme.textMuted),
                    )
                  else if (agencies.isEmpty)
                    const Text(
                      'Nenhuma conta de agência aberta neste local. '
                      'Abra uma na lista de contas.',
                      style: TextStyle(color: JalapaoTheme.textMuted),
                    )
                  else ...[
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final agency in agencies)
                          ChoiceChip(
                            key: Key(
                              'folio_transfer_agency_${agency.folioRef}',
                            ),
                            label: Text(folioDisplayName(agency)),
                            selected: _agencyFolio?.folioRef == agency.folioRef,
                            onSelected: (_) =>
                                setState(() => _agencyFolio = agency),
                          ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    FolioActionButton(
                      key: const Key('folio_transfer_confirm'),
                      label: 'Transferir saldo p/ agência',
                      icon: Icons.swap_horiz,
                      color: JalapaoTheme.info,
                      onPressed: _busy || _agencyFolio == null
                          ? null
                          : () async {
                              final reason = await showFolioReasonDialog(
                                context,
                                title: 'Transferir p/ agência?',
                                hint:
                                    'Ex.: agência confirmou faturamento '
                                    'do grupo',
                                confirmLabel: 'TRANSFERIR',
                                intro:
                                    'Saldo ${formatBrlCents(balance)} migra '
                                    'para ${folioDisplayName(_agencyFolio!)}.',
                              );
                              if (reason == null || !mounted) return;
                              await _run(
                                () async => widget.operator.transferFolio(
                                  folio: folio,
                                  agencyFolio: _agencyFolio!,
                                  reason: reason,
                                ),
                                'Conta transferida p/ agência.',
                              );
                            },
                    ),
                  ],
                ],
                const SizedBox(height: 20),
                const Text(
                  'Fechar sem acerto',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                TextField(
                  key: const Key('folio_close_unpaid_reason'),
                  controller: _reason,
                  maxLines: 2,
                  maxLength: 200,
                  decoration: const InputDecoration(
                    labelText: 'Motivo (obrigatório)',
                    hintText: 'Ex.: saiu 7h10 antes da recepção abrir',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (_) => setState(() {}),
                ),
                const SizedBox(height: 12),
                FolioActionButton(
                  key: const Key('folio_close_unpaid'),
                  label: 'Fechar sem acerto',
                  icon: Icons.warning_amber_rounded,
                  color: JalapaoTheme.danger,
                  onPressed: _busy || _reason.text.trim().isEmpty
                      ? null
                      : () => _run(
                          () async => widget.operator.closeFolio(
                            folio,
                            unpaid: true,
                            reason: _reason.text,
                          ),
                          'Conta fechada sem acerto.',
                        ),
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: const Text('VOLTAR'),
        ),
      ],
    );
  }
}

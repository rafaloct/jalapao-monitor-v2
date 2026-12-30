/// Peças compartilhadas das telas do folio: faixa de sync, chips de
/// estado, seletor de quantidade e diálogos de motivo/erro.
///
/// Padrões de campo do app: alvo de toque ≥ 48dp, texto ≥ 14sp,
/// tokens `JalapaoTheme` (WCAG AA, leitura ao sol) e estado nunca
/// comunicado só por cor (ícone + texto).
library;

import 'package:material_ui/material_ui.dart';

import '../models/folio.dart';
import '../models/payment.dart';
import '../services/folio/folio_operator.dart';
import '../theme/jalapao_theme.dart';
import 'screen_header.dart';
import '../utils/folio_labels.dart';

/// Cabeçalho das telas do folio com voltar + estado de sync visível.
class FolioHeader extends StatelessWidget implements PreferredSizeWidget {
  const FolioHeader({
    super.key,
    required this.title,
    required this.subtitle,
    required this.operator,
  });

  final String title;
  final String subtitle;
  final FolioOperator operator;

  @override
  Size get preferredSize => const Size.fromHeight(ScreenHeader.height);

  @override
  Widget build(BuildContext context) {
    // Safe-area: o título não pode ficar sob a barra de status
    // (tribunal 2026-12-18). O Scaffold reserva preferredSize +
    // padding superior; o SafeArea consome esse padding aqui dentro
    // sem tocar no ScreenHeader compartilhado (issue #374).
    return ColoredBox(
      color: JalapaoTheme.surface,
      child: SafeArea(bottom: false, child: _header(context)),
    );
  }

  Widget _header(BuildContext context) {
    return ScreenHeader(
      leading: IconButton(
        key: const Key('folio_back'),
        tooltip: 'Voltar',
        icon: const Icon(Icons.arrow_back, color: JalapaoTheme.textPrimary),
        onPressed: () => Navigator.of(context).maybePop(),
      ),
      title: Text(title),
      subtitle: Text(subtitle),
      actions: [
        SyncBadge(
          pending: operator.pendingOutboxCount,
          hasError: operator.syncError != null,
          // Estado único entre telas (#374): mesma hora da home.
          lastSyncAt: operator.lastSyncAt,
          onTap: () => operator.forceSync(),
          tooltip: operator.syncError ?? 'Sincronizar',
        ),
      ],
    );
  }
}

/// Faixa de pendências da outbox (offline-first visível, §1.5).
class FolioSyncStrip extends StatelessWidget {
  const FolioSyncStrip({super.key, required this.operator});

  final FolioOperator operator;

  @override
  Widget build(BuildContext context) {
    final error = operator.syncError;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        PendingOutboxBanner(
          pending: operator.pendingOutboxCount,
          onTap: () => operator.forceSync(),
        ),
        if (error != null)
          Container(
            width: double.infinity,
            constraints: const BoxConstraints(minHeight: JalapaoTheme.minTouch),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            color: JalapaoTheme.surfaceMuted,
            child: Row(
              children: [
                const Icon(Icons.cloud_off, color: JalapaoTheme.warn, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Sem conexão — lançamentos ficam neste tablet e '
                    'sobem quando a rede voltar.',
                    style: const TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: JalapaoTheme.textPrimary,
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// Chip de estado com ícone + texto (nunca só cor).
class FolioStateChip extends StatelessWidget {
  const FolioStateChip({
    super.key,
    required this.label,
    required this.color,
    required this.icon,
  });

  factory FolioStateChip.folio(FolioState state) => switch (state) {
    FolioState.open => FolioStateChip(
      label: folioStateLabel(state),
      color: JalapaoTheme.ok,
      icon: Icons.lock_open,
    ),
    FolioState.settled => FolioStateChip(
      label: folioStateLabel(state),
      color: JalapaoTheme.secondaryDeep,
      icon: Icons.check_circle,
    ),
    FolioState.closedUnpaid => FolioStateChip(
      label: folioStateLabel(state),
      color: JalapaoTheme.danger,
      icon: Icons.warning_amber_rounded,
    ),
    FolioState.transferred => FolioStateChip(
      label: folioStateLabel(state),
      color: JalapaoTheme.info,
      icon: Icons.swap_horiz,
    ),
  };

  factory FolioStateChip.order(MealOrderState state) => switch (state) {
    MealOrderState.placed => FolioStateChip(
      label: mealOrderStateLabel(state),
      color: JalapaoTheme.warn,
      icon: Icons.schedule,
    ),
    MealOrderState.confirmed => FolioStateChip(
      label: mealOrderStateLabel(state),
      color: JalapaoTheme.ok,
      icon: Icons.restaurant,
    ),
    MealOrderState.cancelled => FolioStateChip(
      label: mealOrderStateLabel(state),
      color: JalapaoTheme.danger,
      icon: Icons.cancel_outlined,
    ),
    MealOrderState.fulfilled => FolioStateChip(
      label: mealOrderStateLabel(state),
      color: JalapaoTheme.secondaryDeep,
      icon: Icons.check_circle,
    ),
  };

  final String label;
  final Color color;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(minHeight: 32),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color, width: 1.5),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: color, size: 16),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: color,
              fontSize: 14,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

/// Seletor de quantidade com alvos de 48dp (qtd. de item, pratos).
class FolioQtyStepper extends StatelessWidget {
  const FolioQtyStepper({
    super.key,
    required this.value,
    required this.onChanged,
    this.min = 1,
    this.max = 99,
    this.label,
  });

  final int value;
  final ValueChanged<int> onChanged;
  final int min;
  final int max;
  final String? label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (label != null) ...[
          Text(
            label!,
            style: const TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(width: 12),
        ],
        IconButton(
          key: const Key('folio_qty_minus'),
          tooltip: 'Diminuir',
          iconSize: 28,
          constraints: const BoxConstraints(
            minWidth: JalapaoTheme.minTouch,
            minHeight: JalapaoTheme.minTouch,
          ),
          onPressed: value > min ? () => onChanged(value - 1) : null,
          icon: const Icon(Icons.remove_circle_outline),
        ),
        SizedBox(
          width: 48,
          child: Text(
            '$value',
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontFamily: JalapaoTheme.fontFamily,
              color: JalapaoTheme.textPrimary,
              fontSize: 20,
              fontWeight: FontWeight.w700,
              fontFeatures: JalapaoTheme.tabularFigures,
            ),
          ),
        ),
        IconButton(
          key: const Key('folio_qty_plus'),
          tooltip: 'Aumentar',
          iconSize: 28,
          constraints: const BoxConstraints(
            minWidth: JalapaoTheme.minTouch,
            minHeight: JalapaoTheme.minTouch,
          ),
          onPressed: value < max ? () => onChanged(value + 1) : null,
          icon: const Icon(Icons.add_circle_outline),
        ),
      ],
    );
  }
}

/// Botão de ação grande de campo (≥48dp, rótulo legível).
class FolioActionButton extends StatelessWidget {
  const FolioActionButton({
    super.key,
    required this.label,
    required this.icon,
    required this.onPressed,
    this.filled = false,
    this.color = JalapaoTheme.primaryDeep,
  });

  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool filled;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final style = ButtonStyle(
      minimumSize: const WidgetStatePropertyAll(Size(0, JalapaoTheme.minTouch)),
      padding: const WidgetStatePropertyAll(
        EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      ),
      textStyle: const WidgetStatePropertyAll(
        TextStyle(
          fontFamily: JalapaoTheme.fontFamily,
          fontSize: 16,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
    if (filled) {
      return FilledButton.icon(
        onPressed: onPressed,
        icon: Icon(icon),
        label: Text(label),
        style: style.copyWith(
          backgroundColor: WidgetStatePropertyAll(color),
          foregroundColor: const WidgetStatePropertyAll(JalapaoTheme.onPrimary),
        ),
      );
    }
    return OutlinedButton.icon(
      onPressed: onPressed,
      icon: Icon(icon, color: color),
      label: Text(label, style: TextStyle(color: color)),
      style: style.copyWith(
        side: WidgetStatePropertyAll(BorderSide(color: color, width: 1.5)),
      ),
    );
  }
}

void folioSnack(BuildContext context, String message) {
  ScaffoldMessenger.maybeOf(context)?.showSnackBar(
    SnackBar(content: Text(message), duration: const Duration(seconds: 5)),
  );
}

/// Executa um comando do folio traduzindo conflito nomeado para a
/// frase de campo. Retorna `true` em sucesso.
Future<bool> runFolioCommand(
  BuildContext context,
  Future<void> Function() action, {
  String? successMessage,
}) async {
  try {
    await action();
    if (context.mounted && successMessage != null) {
      folioSnack(context, successMessage);
    }
    return true;
  } on FolioConflict catch (conflict) {
    if (context.mounted) folioSnack(context, folioConflictMessage(conflict));
    return false;
  } on PaymentConflict catch (conflict) {
    if (context.mounted) folioSnack(context, paymentConflictMessage(conflict));
    return false;
  } catch (_) {
    if (context.mounted) {
      folioSnack(context, 'Não foi possível concluir. Tente de novo.');
    }
    return false;
  }
}

/// Diálogo de motivo obrigatório (estorno, cancelamento, fechamento
/// sem acerto, transferência). `null` = operador desistiu.
Future<String?> showFolioReasonDialog(
  BuildContext context, {
  required String title,
  required String hint,
  required String confirmLabel,
  String? intro,
}) async {
  final controller = TextEditingController();
  final result = await showDialog<String>(
    context: context,
    barrierLabel: 'Cancelar',
    builder: (dialogContext) => StatefulBuilder(
      builder: (dialogContext, setState) => AlertDialog(
        backgroundColor: JalapaoTheme.background,
        title: Text(title),
        content: SizedBox(
          width: 420,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (intro != null) ...[Text(intro), const SizedBox(height: 12)],
              TextField(
                key: const Key('folio_reason_field'),
                controller: controller,
                autofocus: true,
                maxLines: 3,
                maxLength: 200,
                decoration: InputDecoration(
                  labelText: 'Motivo (obrigatório)',
                  hintText: hint,
                  border: const OutlineInputBorder(),
                ),
                onChanged: (_) => setState(() {}),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('CANCELAR'),
          ),
          FilledButton(
            key: const Key('folio_reason_confirm'),
            onPressed: controller.text.trim().isEmpty
                ? null
                : () => Navigator.pop(dialogContext, controller.text.trim()),
            child: Text(confirmLabel),
          ),
        ],
      ),
    ),
  );
  // Sem dispose imediato: o future completa no início da animação de
  // saída, com o TextField ainda montado sobre o controller.
  return result;
}

/// Ações de pedido de refeição compartilhadas (extrato e cozinha):
/// confirmar garante os covers, servir gera o lançamento em cascata,
/// cancelar exige motivo (spec §6.8).
Future<void> folioConfirmOrder(
  BuildContext context,
  FolioOperator operator,
  MealOrder order,
) => runFolioCommand(
  context,
  () async => operator.confirmOrder(order),
  successMessage: 'Pedido confirmado — cozinha conta ${order.covers} pratos.',
);

Future<void> folioFulfillOrder(
  BuildContext context,
  FolioOperator operator,
  MealOrder order,
) => runFolioCommand(
  context,
  () async => operator.fulfillOrder(order),
  successMessage: 'Servido e lançado na conta.',
);

Future<void> folioCancelOrder(
  BuildContext context,
  FolioOperator operator,
  MealOrder order,
) async {
  final reason = await showFolioReasonDialog(
    context,
    title: 'Cancelar pedido?',
    hint: 'Ex.: grupo desistiu do jantar',
    confirmLabel: 'CANCELAR PEDIDO',
    intro:
        '${mealServiceLabel(order.service)} · ${order.covers} pratos · '
        '${order.serviceDate}',
  );
  if (reason == null || !context.mounted) return;
  await runFolioCommand(
    context,
    () async => operator.cancelOrder(order, reason),
    successMessage: 'Pedido cancelado.',
  );
}

/// Linha de pedido com estado e ações conforme a máquina §7.3.
class FolioOrderTile extends StatelessWidget {
  const FolioOrderTile({
    super.key,
    required this.operator,
    required this.order,
    this.folioName,
  });

  final FolioOperator operator;
  final MealOrder order;

  /// Rótulo da conta (cozinha); no extrato já é o contexto da tela.
  final String? folioName;

  @override
  Widget build(BuildContext context) {
    final title = [
      if (folioName != null) folioName!,
      mealServiceLabel(order.service),
      '${order.covers} pratos',
    ].join(' · ');
    final subtitle = [
      order.serviceDate,
      if (order.itemLabel != null && order.itemLabel!.isNotEmpty)
        order.itemLabel!,
      if (order.unitAmountCents != null)
        formatBrlCents(order.projectedAmountCents),
      if (order.notes != null && order.notes!.isNotEmpty) order.notes!,
      if (order.source == MealOrderSource.touristQr) 'Pedido do hóspede (QR)',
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
                    title,
                    style: const TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: JalapaoTheme.textPrimary,
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                FolioStateChip.order(order.state),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              subtitle,
              style: const TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: JalapaoTheme.textMuted,
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (order.isOpen) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (order.state == MealOrderState.placed)
                    FolioActionButton(
                      key: Key('folio_order_confirm_${order.orderRef}'),
                      label: 'Confirmar',
                      icon: Icons.restaurant,
                      filled: true,
                      color: JalapaoTheme.ok,
                      onPressed: () =>
                          folioConfirmOrder(context, operator, order),
                    ),
                  if (order.state == MealOrderState.confirmed)
                    FolioActionButton(
                      key: Key('folio_order_fulfill_${order.orderRef}'),
                      label: 'Servir e lançar',
                      icon: Icons.check_circle,
                      filled: true,
                      color: JalapaoTheme.secondaryDeep,
                      onPressed: () =>
                          folioFulfillOrder(context, operator, order),
                    ),
                  FolioActionButton(
                    key: Key('folio_order_cancel_${order.orderRef}'),
                    label: 'Cancelar',
                    icon: Icons.cancel_outlined,
                    color: JalapaoTheme.danger,
                    onPressed: () => folioCancelOrder(context, operator, order),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

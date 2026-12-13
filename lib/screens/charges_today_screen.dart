/// Cobranças do dia do atrativo (F3): o operador revê o que foi cobrado hoje
/// e reexibe o ticket de uma entrada paga, sem depender de impressora nem
/// de o sheet PIX ainda estar aberto. Só leitura: não cria, cancela nem
/// estorna cobrança. Online por construção — sem rede mostra erro com retry.
library;

import 'package:material_ui/material_ui.dart';

import '../services/payments/charges_today.dart';
import '../services/payments/entrance_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/ticket_qr_card.dart';

class ChargesTodayScreen extends StatefulWidget {
  final String placeId;
  final String placeName;

  /// Injetável em teste; em produção o cliente padrão do pay-api.
  final PayApiClient? api;

  const ChargesTodayScreen({
    super.key,
    required this.placeId,
    required this.placeName,
    this.api,
  });

  @override
  State<ChargesTodayScreen> createState() => _ChargesTodayScreenState();
}

class _ChargesTodayScreenState extends State<ChargesTodayScreen> {
  late final PayApiClient _api = widget.api ?? PayApiClient();
  late Future<List<PayOrder>> _future = _load();
  String? _openingOrderRef;

  Future<List<PayOrder>> _load() async {
    final orders = await _api.listOrders(placeId: widget.placeId, limit: 200);
    return chargesOfBrtDay(orders, brtDayKeyOf(DateTime.now()));
  }

  void _retry() => setState(() => _future = _load());

  static String _brl(int cents) =>
      'R\$ ${(cents / 100).toStringAsFixed(2).replaceAll('.', ',')}';

  static String _hhmmBrt(DateTime utc) {
    final sp = utc.subtract(const Duration(hours: 3));
    return '${sp.hour.toString().padLeft(2, '0')}:'
        '${sp.minute.toString().padLeft(2, '0')}';
  }

  Future<void> _showTicket(PayOrder order) async {
    setState(() => _openingOrderRef = order.orderRef);
    try {
      final svc = EntranceChargeService(api: _api);
      final ticket = await svc.ticketForOrder(
        placeId: widget.placeId,
        orderRef: order.orderRef,
        product: order.product,
      );
      if (!mounted) return;
      // Dialog simples, não AlertDialog: o AlertDialog do material_ui envolve
      // o conteúdo em IntrinsicWidth, e o QrImageView (qr_flutter) usa
      // LayoutBuilder — sem dimensão intrínseca o diálogo renderiza vazio e
      // escurecido. Mesmo padrão de entrance_charge_sheet.dart.
      await showDialog<void>(
        context: context,
        barrierLabel: 'Fechar ticket',
        builder: (ctx) => Dialog(
          insetPadding: const EdgeInsets.symmetric(
            horizontal: 24,
            vertical: 12,
          ),
          // QR rola se a fonte crescer; o botão FECHAR fica fixo, sempre
          // visível (em 800px de altura o conteúdo inteiro estourava 61px).
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: SingleChildScrollView(
                    child: TicketQrCard(
                      qrText: ticket.qrText,
                      productLabel: order.product,
                      validUntil: ticket.validUntil,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  style: ElevatedButton.styleFrom(
                    minimumSize: const Size(JalapaoTheme.minTouch, 56),
                  ),
                  child: const Text('FECHAR'),
                ),
              ],
            ),
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Não foi possível reexibir o ticket: $e')),
      );
    } finally {
      if (mounted) setState(() => _openingOrderRef = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          'Cobranças de hoje · ${widget.placeName}',
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        actions: [
          IconButton(
            onPressed: _retry,
            icon: const Icon(Icons.refresh),
            tooltip: 'Atualizar',
          ),
        ],
      ),
      body: FutureBuilder<List<PayOrder>>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snap.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text(
                      'Sem conexão com o servidor de pagamentos.',
                      style: TextStyle(fontSize: 18),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 16),
                    ElevatedButton(
                      onPressed: _retry,
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size(JalapaoTheme.minTouch, 56),
                      ),
                      child: const Text('TENTAR DE NOVO'),
                    ),
                  ],
                ),
              ),
            );
          }
          final orders = snap.data ?? const <PayOrder>[];
          if (orders.isEmpty) {
            return const FieldEmptyState(
              icon: Icons.receipt_long,
              title: 'Nenhuma cobrança hoje',
              subtitle:
                  'As cobranças de entrada e de cardápio do dia aparecem aqui.',
              color: JalapaoTheme.primaryDeep,
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: orders.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, i) => _tile(orders[i]),
          );
        },
      ),
    );
  }

  Widget _tile(PayOrder o) {
    final openable = canShowTicket(o);
    final busy = _openingOrderRef == o.orderRef;
    final hora = o.createdAt == null ? '--:--' : _hhmmBrt(o.createdAt!);
    final breakdown = chargeCategoryBreakdown(o);
    return Card(
      color: JalapaoTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
      ),
      child: ListTile(
        minVerticalPadding: 14,
        title: Text(
          '${o.product} · ${_brl(o.amountCents)}',
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w700,
            color: JalapaoTheme.textPrimary,
          ),
        ),
        subtitle: Text(
          '$hora · ${chargeStatusLabel(o.status)}'
          '${openable ? '' : (o.isAwaiting ? ' · sem ticket ainda' : '')}'
          '${breakdown.isEmpty ? '' : '\n${breakdown.join(' · ')}'}',
          style: const TextStyle(fontSize: 15, color: JalapaoTheme.textMuted),
        ),
        trailing: openable
            ? (busy
                  ? const SizedBox(
                      width: 24,
                      height: 24,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.qr_code_2, color: JalapaoTheme.info))
            : null,
        onTap: openable && !busy ? () => _showTicket(o) : null,
      ),
    );
  }
}

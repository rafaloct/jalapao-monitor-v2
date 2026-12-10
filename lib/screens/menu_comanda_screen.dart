/// Comanda do balcao (PAY-5) — itens do cardapio PB, carrinho e cobranca
/// via pay-api: PIX MP (split 1%) ou externo (dinheiro/PIX manual, fee 0).
/// Aberta pelo CounterScreen quando place.type == 'restaurante'.
library;

import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:pocketbase/pocketbase.dart';

import '../config/app_config.dart';
import '../models/menu_item.dart';

import 'package:provider/provider.dart';

import '../providers/enterprise_provider.dart';
import '../services/payments/menu_service.dart';
import '../services/payments/order_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';

class MenuComandaScreen extends StatefulWidget {
  final String placeId;
  final String placeName;

  const MenuComandaScreen({
    super.key,
    required this.placeId,
    required this.placeName,
  });

  @override
  State<MenuComandaScreen> createState() => _MenuComandaScreenState();
}

class _MenuComandaScreenState extends State<MenuComandaScreen> {
  final List<ComandaLine> _cart = [];
  List<MenuItem> _items = [];
  bool _loading = true;
  String? _error;
  bool _charging = false;
  PayOrder? _pixOrder;

  late final MenuService _menu = MenuService(
    pb: PocketBase(AppConfig.pbUrl),
    charge: OrderChargeService(api: PayApiClient()),
  );

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final items = await _menu.loadItems(widget.placeId);
      if (!mounted) return;
      setState(() {
        _items = items;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Sem conexao — cardapio indisponivel.';
        _loading = false;
      });
    }
  }

  int get _totalCents => _cart.fold(0, (s, l) => s + l.totalCents);

  void _add(MenuItem item) {
    setState(() {
      final line = _cart.where((l) => l.item.itemId == item.itemId).firstOrNull;
      if (line != null) {
        line.qty++;
      } else {
        _cart.add(ComandaLine(item: item));
      }
    });
  }

  void _dec(ComandaLine line) {
    setState(() {
      if (line.qty > 1) {
        line.qty--;
      } else {
        _cart.remove(line);
      }
    });
  }

  String _brl(int cents) =>
      'R\$ ${(cents / 100).toStringAsFixed(2).replaceAll('.', ',')}';

  /// GRAFO-PAY5: o botao externo cobre dinheiro E pix manual — sem escolha
  /// o fechamento conciliaria metodos errados. Dialogo minimo antes de cobrar.
  Future<void> _chargeExternal() async {
    if (_cart.isEmpty || _charging) return;
    final method = await showDialog<String>(
      context: context,
      builder: (dCtx) => SimpleDialog(
        title: const Text('Como foi recebido?'),
        children: [
          for (final e in const {
            'pm_dinheiro': 'Dinheiro',
            'pm_pix': 'PIX manual (fora do MP)',
            'pm_cartao_debito': 'Cartao debito',
            'pm_cartao_credito': 'Cartao credito',
          }.entries)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(dCtx, e.key),
              child: Text(e.value),
            ),
        ],
      ),
    );
    if (method == null) return;
    await _charge(external: true, methodRef: method);
  }

  Future<void> _charge({required bool external, String? methodRef}) async {
    if (_cart.isEmpty || _charging) return;
    setState(() => _charging = true);
    final itemQty = _cart.fold<int>(0, (s, l) => s + l.qty);
    try {
      final res = await _menu.placeOrder(
        placeId: widget.placeId,
        lines: List.of(_cart),
        preferExternal: external,
      );
      if (!mounted) return;
      // GRAFO-PAY5 interoperabilidade: a venda vira recibo `receipt` na
      // serie R do empreendimento — o fechamento diario reconcilia porque
      // deriva da caixa de recibos, sem consultar rede. Cancelamentos usam
      // o fluxo de void ja existente (ordem dinheiro→papel).
      try {
        await context.read<EnterpriseProvider>().issueMenuOrderReceipt(
          placeId: widget.placeId,
          placeName: widget.placeName,
          linkedRef: res.charge.order.orderRef,
          totalCents: res.charge.order.amountCents,
          paymentMethodRef: methodRef ?? 'pm_pix',
          itemQty: itemQty,
        );
      } catch (_) {}
      if (res.charge.needsPixDisplay) {
        setState(() {
          _pixOrder = res.charge.order;
          _charging = false;
        });
        return;
      }
      _done(
        res.charge.order,
        external
            ? 'Recebido fora do MP — sem taxa.'
            : 'Pago via Mercado Pago (PIX).',
      );
    } on PayApiUnavailable {
      _fail('Pay-api offline — lance a comanda manualmente (dinheiro/PIX).');
    } on PayApiException catch (e) {
      _fail('Cobrança recusada (${e.statusCode}).');
    } catch (e) {
      _fail('Falha ao registrar pedido: $e');
    }
  }

  void _done(PayOrder order, String msg) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text('$msg · ${order.orderRef}')));
    setState(() {
      _cart.clear();
      _pixOrder = null;
      _charging = false;
    });
  }

  void _fail(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
    setState(() => _charging = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        backgroundColor: JalapaoTheme.background,
        title: Text('COMANDA — ${widget.placeName}'),
      ),
      body: _pixOrder != null
          ? _buildPix()
          : _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? Center(child: Text(_error!))
          : Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: _buildItems()),
                SizedBox(width: 340, child: _buildCart()),
              ],
            ),
    );
  }

  Widget _buildItems() {
    final byCat = <String, List<MenuItem>>{};
    for (final i in _items) {
      byCat.putIfAbsent(i.category, () => []).add(i);
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        for (final entry in byCat.entries) ...[
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(
              entry.key.toUpperCase(),
              style: const TextStyle(
                color: JalapaoTheme.primaryDeep,
                fontWeight: FontWeight.w700,
                letterSpacing: 1.1,
              ),
            ),
          ),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final item in entry.value)
                InkWell(
                  onTap: () => _add(item),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    width: 200,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: JalapaoTheme.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: JalapaoTheme.outline),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.name,
                          style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 14,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          item.priceLabel,
                          style: const TextStyle(
                            color: JalapaoTheme.secondaryDeep,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _buildCart() {
    return Container(
      color: JalapaoTheme.surface,
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          const Text(
            'PEDIDO',
            style: TextStyle(
              fontWeight: FontWeight.w700,
              letterSpacing: 1.1,
              color: JalapaoTheme.textPrimary,
            ),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: _cart.isEmpty
                ? const Center(
                    child: Text(
                      'Toque nos itens para montar a comanda.',
                      style: TextStyle(color: JalapaoTheme.textMuted),
                    ),
                  )
                : ListView(
                    children: [
                      for (final l in _cart)
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${l.qty}x ${l.item.name}',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            IconButton(
                              icon: const Icon(
                                Icons.remove_circle_outline,
                                size: 20,
                              ),
                              onPressed: () => _dec(l),
                            ),
                            Text(_brl(l.totalCents)),
                          ],
                        ),
                    ],
                  ),
          ),
          const Divider(),
          Text(
            'TOTAL  ${_brl(_totalCents)}',
            style: const TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w800,
              color: JalapaoTheme.primaryDeep,
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: 52,
            child: ElevatedButton.icon(
              onPressed: _cart.isEmpty || _charging
                  ? null
                  : () => _charge(external: false),
              icon: const Icon(Icons.pix),
              label: const Text('COBRAR PIX (MP)'),
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.primaryDeep,
                foregroundColor: JalapaoTheme.onPrimary,
              ),
            ),
          ),
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            height: 44,
            child: OutlinedButton.icon(
              onPressed: _cart.isEmpty || _charging ? null : _chargeExternal,
              icon: const Icon(Icons.payments_outlined),
              label: const Text('DINHEIRO / PIX MANUAL'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPix() {
    final png = _pixOrder?.pixQrBase64;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text(
            'PAGUE COM PIX NO MERCADO PAGO',
            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
          ),
          const SizedBox(height: 16),
          if (png != null)
            Image.memory(base64Decode(png), width: 280, height: 280)
          else
            SelectableText(
              _pixOrder?.pixQrCode ?? '',
              style: const TextStyle(fontSize: 12),
            ),
          const SizedBox(height: 12),
          Text(
            'Total: ${_brl(_pixOrder?.amountCents ?? 0)}',
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          const Text(
            'Aguardando confirmação do webhook…',
            style: TextStyle(color: JalapaoTheme.textMuted),
          ),
          TextButton(
            onPressed: () => setState(() => _pixOrder = null),
            child: const Text('VOLTAR'),
          ),
        ],
      ),
    );
  }
}

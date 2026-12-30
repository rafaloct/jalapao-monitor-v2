/// Comanda do balcao (PAY-5) — itens do cardapio PB, carrinho e cobranca
/// via pay-api: PIX MP (split 1%) ou externo (dinheiro/PIX manual, fee 0).
/// Aberta pelo CounterScreen quando place.type == 'restaurante'.
///
/// Offline-first: o cardapio cai no cache Hive quando o PB nao responde e
/// a venda externa e registrada na outbox local — o operador vende sem
/// sinal e o pedido drena para `menu_orders` quando a rede volta. PIX MP
/// exige rede por natureza; quando liquidado, o polling confirma e marca
/// o pedido como pago (webhook e a autoridade — o polling e a UI).
library;

import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';

import '../db/outbox_store.dart';
import '../models/menu_item.dart';

import 'package:provider/provider.dart';

import '../providers/enterprise_provider.dart';
import '../services/payments/menu_cache_store.dart';
import '../services/payments/menu_service.dart';
import '../services/payments/order_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';
import '../services/device_session.dart';

/// AppBar da comanda: fundo claro (`background`) com título e ícones em
/// `textPrimary`. O tema global pinta o título de branco (`onPrimary`), o que
/// deixava "COMANDA — ..." ilegível sobre o fundo claro.
@visibleForTesting
AppBar buildComandaAppBar(BuildContext context, String placeName) {
  final base = Theme.of(context).appBarTheme.titleTextStyle;
  return AppBar(
    backgroundColor: JalapaoTheme.background,
    foregroundColor: JalapaoTheme.textPrimary,
    iconTheme: const IconThemeData(color: JalapaoTheme.textPrimary),
    titleTextStyle: (base ?? const TextStyle()).copyWith(
      color: JalapaoTheme.textPrimary,
    ),
    title: Text('COMANDA — $placeName'),
  );
}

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
  final PayApiClient _api = PayApiClient();
  List<MenuItem> _items = [];
  bool _loading = true;
  bool _offline = false;
  String? _error;
  bool _charging = false;
  PayOrder? _pixOrder;
  String? _openOrderId;
  Timer? _pollTimer;
  MenuService? _menu;

  @override
  void initState() {
    super.initState();
    _boot();
  }

  Future<void> _boot() async {
    MenuCacheStore? cache;
    try {
      cache = await MenuCacheStore.open();
    } catch (_) {
      cache = null;
    }
    if (!mounted) return;
    final outbox = context.read<OutboxStore?>();
    _menu = MenuService(
      pb: DeviceSession.client(),
      charge: OrderChargeService(api: _api),
      cache: cache,
      outbox: outbox,
    );
    await _load();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final menu = _menu;
    if (menu == null) return;
    try {
      final result = await menu.loadItems(widget.placeId);
      if (!mounted) return;
      setState(() {
        _items = result.items;
        _offline = result.offline;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Sem conexao e sem cardapio sincronizado.';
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
    final menu = _menu;
    if (menu == null) return;
    setState(() => _charging = true);
    final itemQty = _cart.fold<int>(0, (s, l) => s + l.qty);
    try {
      // Offline: a venda externa nao depende de nenhuma rede — outbox
      // local + recibo serie R. PIX MP nunca chega aqui (botao desabilitado).
      if (_offline) {
        if (!external) {
          _fail(
            'PIX Mercado Pago exige conexao — receba em dinheiro/PIX manual.',
          );
          return;
        }
        final orderId = await menu.placeOrderOffline(
          placeId: widget.placeId,
          lines: List.of(_cart),
          paymentMethodRef: methodRef ?? 'pm_dinheiro',
        );
        await _issueReceipt(
          linkedRef: orderId,
          totalCents: _totalCents,
          methodRef: methodRef ?? 'pm_dinheiro',
          itemQty: itemQty,
        );
        _doneOffline(orderId);
        return;
      }
      final res = await menu.placeOrder(
        placeId: widget.placeId,
        lines: List.of(_cart),
        preferExternal: external,
      );
      if (!mounted) return;
      // GRAFO-PAY5 interoperabilidade: a venda vira recibo `receipt` na
      // serie R do empreendimento — o fechamento diario reconcilia porque
      // deriva da caixa de recibos, sem consultar rede. Cancelamentos usam
      // o fluxo de void ja existente (ordem dinheiro→papel).
      await _issueReceipt(
        linkedRef: res.charge.order.orderRef,
        totalCents: res.charge.order.amountCents,
        methodRef: methodRef ?? 'pm_pix',
        itemQty: itemQty,
      );
      if (res.charge.needsPixDisplay) {
        setState(() {
          _pixOrder = res.charge.order;
          _openOrderId = res.orderId;
          _charging = false;
        });
        _startPixPolling(res.charge.order.orderRef);
        return;
      }
      _done(
        res.charge.order,
        external
            ? 'Recebido fora do MP — sem taxa.'
            : 'Pago via Mercado Pago (PIX).',
      );
    } on PayApiUnavailable {
      // Rede caiu no meio da venda externa: converte para o registro
      // offline em vez de perder a comanda — o operador JA recebeu o
      // dinheiro. PIX MP nao tem conversao honesta — falha orientando.
      if (external && menu.outbox != null) {
        try {
          final orderId = await menu.placeOrderOffline(
            placeId: widget.placeId,
            lines: List.of(_cart),
            paymentMethodRef: methodRef ?? 'pm_dinheiro',
          );
          await _issueReceipt(
            linkedRef: orderId,
            totalCents: _totalCents,
            methodRef: methodRef ?? 'pm_dinheiro',
            itemQty: itemQty,
          );
          _doneOffline(orderId);
          return;
        } catch (e) {
          _fail('Falha ao registrar offline: $e');
          return;
        }
      }
      _fail('Pay-api offline — lance a comanda manualmente (dinheiro/PIX).');
    } on PayApiException catch (e) {
      _fail('Cobrança recusada (${e.statusCode}).');
    } catch (e) {
      _fail('Falha ao registrar pedido: $e');
    }
  }

  Future<void> _issueReceipt({
    required String linkedRef,
    required int totalCents,
    required String methodRef,
    required int itemQty,
  }) async {
    try {
      await context.read<EnterpriseProvider>().issueMenuOrderReceipt(
        placeId: widget.placeId,
        placeName: widget.placeName,
        linkedRef: linkedRef,
        totalCents: totalCents,
        paymentMethodRef: methodRef,
        itemQty: itemQty,
      );
    } catch (_) {}
  }

  /// Polling da liquidacao PIX (PAY-8, mesmo padrao do fluxo de entrada):
  /// 3s por ate ~3min. O webhook do pay-api e a autoridade — aqui e so a
  /// UI convergindo; timeout nunca cancela a ordem no servidor.
  void _startPixPolling(String orderRef) {
    _pollTimer?.cancel();
    var attempts = 0;
    _pollTimer = Timer.periodic(const Duration(seconds: 3), (t) async {
      attempts++;
      if (!mounted) {
        t.cancel();
        return;
      }
      if (attempts > 60) {
        t.cancel();
        return;
      }
      try {
        final order = await _api.getOrder(orderRef);
        if (!mounted) {
          t.cancel();
          return;
        }
        if (order.isPaid) {
          t.cancel();
          final openId = _openOrderId;
          if (openId != null) {
            unawaited(
              _menu?.markPixPaid(
                placeId: widget.placeId,
                orderId: openId,
                paymentRef: order.orderRef,
              ),
            );
          }
          _done(order, 'PIX confirmado — Mercado Pago liquidou.');
        }
      } catch (_) {
        // polling best-effort — uma falha de rede nao cancela a espera
      }
    });
  }

  void _done(PayOrder order, String msg) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text('$msg · ${order.orderRef}')));
    setState(() {
      _cart.clear();
      _pixOrder = null;
      _openOrderId = null;
      _charging = false;
    });
  }

  void _doneOffline(String orderId) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Venda registrada offline — sincroniza quando a rede voltar · $orderId',
        ),
      ),
    );
    setState(() {
      _cart.clear();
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
      appBar: buildComandaAppBar(context, widget.placeName),
      body: _pixOrder != null
          ? _buildPix()
          : _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? Center(child: Text(_error!))
          : Column(
              children: [
                if (_offline)
                  Container(
                    width: double.infinity,
                    color: JalapaoTheme.secondaryDeep,
                    padding: const EdgeInsets.symmetric(
                      vertical: 6,
                      horizontal: 12,
                    ),
                    child: const Text(
                      'OFFLINE — cardapio da ultima sincronia · vendas em dinheiro/PIX manual registradas no tablet',
                      style: TextStyle(
                        color: JalapaoTheme.onPrimary,
                        fontSize: 14,
                      ),
                    ),
                  ),
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: _buildItems()),
                      SizedBox(width: 340, child: _buildCart()),
                    ],
                  ),
                ),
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
              onPressed: _cart.isEmpty || _charging || _offline
                  ? null
                  : () => _charge(external: false),
              icon: const Icon(Icons.pix),
              label: Text(
                _offline ? 'PIX MP EXIGE CONEXAO' : 'COBRAR PIX (MP)',
              ),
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
              style: const TextStyle(fontSize: 14),
            ),
          const SizedBox(height: 12),
          Text(
            'Total: ${_brl(_pixOrder?.amountCents ?? 0)}',
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          const Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                width: 14,
                height: 14,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
              SizedBox(width: 8),
              Text(
                'Aguardando confirmação do pagamento…',
                style: TextStyle(color: JalapaoTheme.textMuted),
              ),
            ],
          ),
          TextButton(
            onPressed: () {
              _pollTimer?.cancel();
              setState(() => _pixOrder = null);
            },
            child: const Text('VOLTAR'),
          ),
        ],
      ),
    );
  }
}

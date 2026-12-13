/// Bottom sheet de cobranca de entrada (PAY-8) — oferecido pelo controle
/// de fluxo DEPOIS do registro da entrada, somente quando o place tem
/// `payments_mode` ativo e produtos no catalogo.
///
/// Invariantes normativas:
/// - Nunca bloqueia: dispensa a qualquer momento ("SEM COBRANCA", toque
///   fora, botao voltar) e a entrada ja esta registrada de qualquer forma.
/// - Ticket TLP1 nunca e voucher/TTS — o selo obrigatorio vai no cartao.
/// - Venda por pessoa (PAY-9): contador por produto/categoria, soma limitada
///   ao pax do grupo (pode ser menor — quem paga na maquininha do operador
///   ou e isento fica fora). Total zero (so isentos) nao cria pedido.
library;

import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';

import '../models/ticket_product.dart';
import '../services/payments/entrance_cart.dart';
import '../services/payments/entrance_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';
import 'ticket_qr_card.dart';

enum _SheetStage {
  loading,
  select,
  method,
  pix,
  timeout,
  ticket,
  exemptOnly,
  error,
}

/// Abre o fluxo de cobranca de entrada para [paxQty] pessoas. Retorna
/// `true` quando uma cobranca foi concluida (liquida ou em andamento),
/// `false`/null quando o operador pulou — os dois desfechos sao legitimos
/// e o chamador nao deve tratar skip como erro.
Future<bool?> showEntranceChargeSheet(
  BuildContext context, {
  required EntranceChargeService service,
  required String placeId,
  required String placeName,
  required int paxQty,
  String confirmedBy = '',
  List<TicketProduct>? prefetchedProducts,
}) {
  // showDialog em vez de showModalBottomSheet: o bottom sheet resolve
  // MaterialLocalizations.of eager no contexto do chamador — indisponivel
  // nesta arvore (travava com null-check em producao). showDialog delega
  // a resolucao ao contexto da propria rota — padrao usado em todo o app.
  return showDialog<bool>(
    context: context,
    // barrierLabel explicito: o default resolveria MaterialLocalizations.of
    // no contexto do chamador — lookup indisponivel em frames pos-await
    // nesta arvore (crash null-check). O conteudo do dialogo nao depende
    // desse lookup porque constroi em contextos proprios da rota.
    barrierLabel: 'Cobranca de entrada',
    builder: (_) => Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
      child: EntranceChargeSheet(
        service: service,
        placeId: placeId,
        placeName: placeName,
        paxQty: paxQty,
        confirmedBy: confirmedBy,
        prefetchedProducts: prefetchedProducts,
      ),
    ),
  );
}

class EntranceChargeSheet extends StatefulWidget {
  final EntranceChargeService service;
  final String placeId;
  final String placeName;
  final int paxQty;
  final String confirmedBy;
  final List<TicketProduct>? prefetchedProducts;

  const EntranceChargeSheet({
    super.key,
    required this.service,
    required this.placeId,
    required this.placeName,
    required this.paxQty,
    this.confirmedBy = '',
    this.prefetchedProducts,
  });

  @override
  State<EntranceChargeSheet> createState() => _EntranceChargeSheetState();
}

class _EntranceChargeSheetState extends State<EntranceChargeSheet> {
  _SheetStage _stage = _SheetStage.loading;
  List<TicketProduct> _products = [];
  EntranceCart _cart = EntranceCart(products: const [], paxLimit: 0);
  PayOrder? _order;
  IssuedTicket? _ticket;
  String? _errorDetail;
  bool _busy = false;
  Timer? _pollTimer;

  EntranceChargeService get _svc => widget.service;

  @override
  void initState() {
    super.initState();
    if (widget.prefetchedProducts != null) {
      _setProducts(widget.prefetchedProducts!);
      _stage = _products.isEmpty ? _SheetStage.error : _SheetStage.select;
      if (_products.isEmpty) _errorDetail = 'catalogo vazio';
    } else {
      unawaited(_load());
    }
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final products = await _svc.loadActiveProducts(widget.placeId);
      if (!mounted) return;
      setState(() {
        _setProducts(products);
        if (products.isEmpty) {
          _errorDetail = 'catalogo vazio';
          _stage = _SheetStage.error;
        } else {
          _stage = _SheetStage.select;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _errorDetail = 'sem conexao';
        _stage = _SheetStage.error;
      });
    }
  }

  String _brl(int cents) =>
      'R\$ ${(cents / 100).toStringAsFixed(2).replaceAll('.', ',')}';

  void _setProducts(List<TicketProduct> products) {
    _products = products;
    _cart = EntranceCart(products: products, paxLimit: widget.paxQty);
  }

  /// Avanca da selecao: com valor vai para a escolha do meio; so isentos
  /// encerra sem pedido no pay-api.
  void _continue() {
    if (_cart.isEmpty) return;
    setState(() {
      _stage = _cart.needsOrder ? _SheetStage.method : _SheetStage.exemptOnly;
    });
  }

  Future<void> _charge({required bool external}) async {
    if (!_cart.needsOrder || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await _svc.chargeCart(
        placeId: widget.placeId,
        cart: _cart,
        preferExternal: external,
        confirmedBy: widget.confirmedBy,
      );
      if (!mounted) return;
      final order = res.order;
      if (res.needsPixDisplay) {
        setState(() {
          _order = order;
          _busy = false;
          _stage = _SheetStage.pix;
        });
        _startPolling(order.orderRef);
        return;
      }
      if (order.isPaid) {
        await _fetchTicket(order);
        return;
      }
      // Externo ainda aguardando confirmacao — confirma agora (o operador
      // atesta o recebimento ao escolher este caminho).
      final confirmed = await _svc.charge.api.confirmExternalOrder(
        orderRef: order.orderRef,
        confirmedBy: widget.confirmedBy,
      );
      if (!mounted) return;
      await _fetchTicket(confirmed);
    } on PayApiUnavailable {
      _fail('Pay-api offline — cobre manualmente e lance depois.');
    } on PayApiException catch (e) {
      _fail('Cobrança recusada (${e.statusCode}).');
    } catch (e) {
      _fail('Falha na cobrança: $e');
    }
  }

  Future<void> _fetchTicket(PayOrder order) async {
    try {
      final ticket = await _svc.ticketForOrder(
        placeId: widget.placeId,
        orderRef: order.orderRef,
        // Resumo do servidor (`2x Inteira + 1x Meia`) — mesmo texto que o
        // webhook usa ao auto-emitir; pedidos antigos trazem o nome.
        product: order.product.isNotEmpty ? order.product : _cart.summary,
      );
      if (!mounted) return;
      setState(() {
        _order = order;
        _ticket = ticket;
        _busy = false;
        _stage = _SheetStage.ticket;
      });
    } catch (e) {
      _fail('Pago, mas ticket falhou — emita depois pelo histórico. ($e)');
    }
  }

  void _startPolling(String orderRef) {
    _pollTimer?.cancel();
    var attempts = 0;
    _pollTimer = Timer.periodic(const Duration(seconds: 3), (t) async {
      attempts++;
      if (!mounted) {
        t.cancel();
        return;
      }
      if (attempts > 60) {
        // Timeout de ~3 min: nunca morrer em silencio — o operador precisa
        // decidir. O webhook do servidor continua emitindo o ticket mesmo
        // com o sheet fechado, entao todas as saidas sao seguras.
        t.cancel();
        if (_stage == _SheetStage.pix) {
          setState(() => _stage = _SheetStage.timeout);
        }
        return;
      }
      try {
        final order = await _svc.api.getOrder(orderRef);
        if (!mounted) {
          t.cancel();
          return;
        }
        if (order.isPaid) {
          t.cancel();
          await _fetchTicket(order);
        }
      } catch (_) {
        // polling best-effort — uma falha de rede nao cancela a espera
      }
    });
  }

  /// Verificacao manual a partir do estagio de timeout: se o PIX caiu,
  /// emite o ticket; se ainda esta pendente, o operador escolhe entre
  /// esperar mais um ciclo ou fechar — o servidor emite sozinho via webhook.
  Future<void> _checkNow() async {
    final order = _order;
    if (order == null || _busy) return;
    setState(() => _busy = true);
    try {
      final fresh = await _svc.api.getOrder(order.orderRef);
      if (!mounted) return;
      if (fresh.isPaid) {
        setState(() => _busy = false);
        await _fetchTicket(fresh);
        return;
      }
      setState(() {
        _order = fresh;
        _busy = false;
        _stage = _SheetStage.pix;
      });
      _startPolling(fresh.orderRef);
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
    }
  }

  void _fail(String msg) {
    if (!mounted) return;
    setState(() {
      _errorDetail = msg;
      _busy = false;
      _stage = _SheetStage.error;
    });
  }

  void _close(bool charged) {
    _pollTimer?.cancel();
    if (mounted) Navigator.of(context).pop(charged);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        constraints: const BoxConstraints(maxWidth: 560),
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        decoration: const BoxDecoration(
          color: JalapaoTheme.background,
          borderRadius: BorderRadius.all(Radius.circular(20)),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _buildHeader(),
              const SizedBox(height: 12),
              switch (_stage) {
                _SheetStage.loading => _buildLoading(),
                _SheetStage.select => _buildSelect(),
                _SheetStage.method => _buildMethod(),
                _SheetStage.pix => _buildPix(),
                _SheetStage.timeout => _buildTimeout(),
                _SheetStage.ticket => _buildTicket(),
                _SheetStage.exemptOnly => _buildExemptOnly(),
                _SheetStage.error => _buildError(),
              },
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Row(
      children: [
        Expanded(
          child: Text(
            'COBRAR ENTRADA — ${widget.placeName}',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15,
              letterSpacing: 0.8,
              color: JalapaoTheme.primaryDeep,
            ),
          ),
        ),
        IconButton(
          icon: const Icon(Icons.close),
          tooltip: 'Fechar sem cobrar',
          onPressed: () => _close(false),
        ),
      ],
    );
  }

  Widget _buildLoading() {
    return const Padding(
      padding: EdgeInsets.all(32),
      child: Center(child: CircularProgressIndicator()),
    );
  }

  Widget _buildSelect() {
    final pax = widget.paxQty;
    final cart = _cart;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '$pax pessoa${pax > 1 ? 's' : ''} já registrada${pax > 1 ? 's' : ''}. '
          'Vender ingresso pelo app? (opcional — quem paga na maquininha '
          'ou é isento pode ficar de fora)',
          style: const TextStyle(color: JalapaoTheme.textMuted),
        ),
        const SizedBox(height: 12),
        for (final p in _products) _buildCounterRow(p),
        const SizedBox(height: 4),
        Text(
          'Selecionados: ${cart.totalQty} de $pax · '
          'Total: ${_brl(cart.totalCents)}',
          key: const Key('entrance_cart_total'),
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
        ),
        if (cart.remaining == 0 && pax > 0)
          const Padding(
            padding: EdgeInsets.only(top: 2),
            child: Text(
              'Limite do grupo atingido.',
              style: TextStyle(fontSize: 11, color: JalapaoTheme.textFaint),
            ),
          ),
        const SizedBox(height: 10),
        ElevatedButton(
          key: const Key('entrance_cart_continue'),
          onPressed: cart.isEmpty ? null : _continue,
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(double.infinity, 52),
          ),
          child: Text(
            cart.isZeroTotal
                ? 'SÓ ISENTOS — SEM COBRANÇA'
                : 'COBRAR ${_brl(cart.totalCents)}',
          ),
        ),
        const SizedBox(height: 8),
        OutlinedButton(
          onPressed: () => _close(false),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(double.infinity, JalapaoTheme.minTouch),
          ),
          child: const Text('PULAR — SEM VENDA PELO APP'),
        ),
      ],
    );
  }

  Widget _buildCounterRow(TicketProduct p) {
    final qty = _cart.qtyOf(p);
    final subtitle = [
      p.categoryLabel,
      if (p.isExempt && p.exemptionReason.isNotEmpty) p.exemptionReason,
    ].join(' · ');
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: JalapaoTheme.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: qty > 0 ? JalapaoTheme.primaryDeep : JalapaoTheme.outline,
            width: 1.5,
          ),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    p.name,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                    ),
                  ),
                  Text(
                    p.isExempt
                        ? '$subtitle · sem valor'
                        : '$subtitle · ${p.priceLabel}/pessoa',
                    style: const TextStyle(
                      fontSize: 12,
                      color: JalapaoTheme.textMuted,
                    ),
                  ),
                ],
              ),
            ),
            IconButton(
              key: Key('entrance_dec_${EntranceCart.keyOf(p)}'),
              tooltip: 'Menos',
              icon: const Icon(Icons.remove_circle_outline),
              onPressed: _cart.canDecrement(p)
                  ? () => setState(() => _cart.decrement(p))
                  : null,
            ),
            SizedBox(
              width: 28,
              child: Text(
                '$qty',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 17,
                ),
              ),
            ),
            IconButton(
              key: Key('entrance_inc_${EntranceCart.keyOf(p)}'),
              tooltip: 'Mais',
              icon: const Icon(Icons.add_circle_outline),
              onPressed: _cart.canIncrement(p)
                  ? () => setState(() => _cart.increment(p))
                  : null,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMethod() {
    final cart = _cart;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final l in cart.lines)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Text(
              l.product.isExempt
                  ? '${l.qty}× ${l.product.name} (isento)'
                  : '${l.qty}× ${l.product.name} — ${_brl(l.subtotalCents)}',
              style: const TextStyle(fontSize: 14),
            ),
          ),
        const SizedBox(height: 4),
        Text(
          'Total: ${_brl(cart.totalCents)}',
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 4),
        const Text(
          'PIX pelo app tem taxa da plataforma de 1% além da taxa do '
          'Mercado Pago. Dinheiro/maquininha própria não tem taxa.',
          style: TextStyle(fontSize: 11, color: JalapaoTheme.textFaint),
        ),
        const SizedBox(height: 12),
        ElevatedButton.icon(
          onPressed: _busy ? null : () => _charge(external: false),
          icon: const Icon(Icons.pix),
          label: const Text('PIX MERCADO PAGO'),
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(double.infinity, 52),
          ),
        ),
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: _busy ? null : () => _charge(external: true),
          icon: const Icon(Icons.payments_outlined),
          label: const Text('DINHEIRO / PIX MANUAL'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(double.infinity, 48),
          ),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: _busy
              ? null
              : () => setState(() => _stage = _SheetStage.select),
          child: const Text('VOLTAR'),
        ),
      ],
    );
  }

  /// So isentos/gratuitos: nada a cobrar, nenhum pedido no pay-api.
  Widget _buildExemptOnly() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Icon(Icons.check_circle, color: JalapaoTheme.ok, size: 36),
        const SizedBox(height: 8),
        Text(
          '${_cart.summary} — sem valor a cobrar.',
          textAlign: TextAlign.center,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        const Text(
          'Nenhum pedido foi criado. A entrada já está registrada.',
          textAlign: TextAlign.center,
          style: TextStyle(color: JalapaoTheme.textMuted, fontSize: 12),
        ),
        const SizedBox(height: 12),
        ElevatedButton(
          onPressed: () => _close(false),
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(double.infinity, 52),
          ),
          child: const Text('CONCLUIR'),
        ),
        TextButton(
          onPressed: () => setState(() => _stage = _SheetStage.select),
          child: const Text('VOLTAR'),
        ),
      ],
    );
  }

  Widget _buildPix() {
    final order = _order;
    final png = order?.pixQrBase64;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'PAGUE COM PIX — QR NA TELA',
          textAlign: TextAlign.center,
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
        ),
        const SizedBox(height: 12),
        Center(
          child: png != null
              ? Image.memory(base64Decode(png), width: 240, height: 240)
              : SelectableText(
                  order?.pixQrCode ?? '',
                  style: const TextStyle(fontSize: 11),
                ),
        ),
        const SizedBox(height: 10),
        Text(
          'Total: ${_brl(order?.amountCents ?? 0)}',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        const Text(
          'Aguardando pagamento… o ticket aparece automaticamente.\n'
          'Pode fechar sem medo: mesmo fechado, quando o PIX cair o\n'
          'servidor emite o ticket sozinho.',
          textAlign: TextAlign.center,
          style: TextStyle(color: JalapaoTheme.textMuted, fontSize: 12),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: () => _close(true),
          child: const Text('FECHAR — TICKET SAI SOZINHO'),
        ),
      ],
    );
  }

  /// Estagio de resolucao apos ~3 min sem liquidacao do PIX. Nunca e um
  /// beco sem saida: verificar de novo reinicia o ciclo, e fechar delega
  /// a emissao ao webhook do servidor (ticketForOrder e idempotente).
  Widget _buildTimeout() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Icon(Icons.schedule, color: JalapaoTheme.warn, size: 40),
        const SizedBox(height: 10),
        const Text(
          'PIX AINDA NAO CAIU',
          textAlign: TextAlign.center,
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
        ),
        const SizedBox(height: 8),
        Text(
          'O turista pode estar com o banco lento ou sem sinal. '
          'Total: ${_brl(_order?.amountCents ?? 0)}.',
          textAlign: TextAlign.center,
          style: const TextStyle(color: JalapaoTheme.textMuted, fontSize: 13),
        ),
        const SizedBox(height: 16),
        ElevatedButton.icon(
          onPressed: _busy ? null : _checkNow,
          icon: const Icon(Icons.refresh),
          label: Text(_busy ? 'VERIFICANDO…' : 'VERIFICAR DE NOVO'),
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(double.infinity, 52),
          ),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: () => _close(true),
          child: const Text('FECHAR — TICKET SAI SOZINHO QUANDO CAIR'),
        ),
      ],
    );
  }

  Widget _buildTicket() {
    final t = _ticket!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.check_circle, color: JalapaoTheme.ok, size: 22),
            SizedBox(width: 8),
            Text(
              'PAGAMENTO CONFIRMADO',
              style: TextStyle(
                fontWeight: FontWeight.w800,
                color: JalapaoTheme.ok,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        TicketQrCard(
          qrText: t.qrText,
          productLabel: _order?.product ?? t.payload,
          validUntil: t.validUntil,
        ),
        const SizedBox(height: 12),
        ElevatedButton(
          onPressed: () => _close(true),
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
            minimumSize: const Size(double.infinity, 52),
          ),
          child: const Text('CONCLUIR'),
        ),
      ],
    );
  }

  Widget _buildError() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Icon(Icons.cloud_off, color: JalapaoTheme.warn, size: 36),
        const SizedBox(height: 8),
        Text(
          'Cobrança indisponível (${_errorDetail ?? 'erro'}).',
          textAlign: TextAlign.center,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        const Text(
          'A entrada já está registrada. Cobre manualmente se necessário — '
          'o fechamento do dia concilia dinheiro/PIX externo.',
          textAlign: TextAlign.center,
          style: TextStyle(color: JalapaoTheme.textMuted, fontSize: 12),
        ),
        const SizedBox(height: 12),
        OutlinedButton(
          onPressed: () => _close(false),
          child: const Text('FECHAR'),
        ),
      ],
    );
  }
}

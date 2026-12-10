/// Bottom sheet de cobranca de entrada (PAY-8) — oferecido pelo controle
/// de fluxo DEPOIS do registro da entrada, somente quando o place tem
/// `payments_mode` ativo e produtos no catalogo.
///
/// Invariantes normativas:
/// - Nunca bloqueia: dispensa a qualquer momento ("SEM COBRANCA", toque
///   fora, botao voltar) e a entrada ja esta registrada de qualquer forma.
/// - Ticket TLP1 nunca e voucher/TTS — o selo obrigatorio vai no cartao.
library;

import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';

import '../models/ticket_product.dart';
import '../services/payments/entrance_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';
import 'ticket_qr_card.dart';

enum _SheetStage { loading, select, method, pix, timeout, ticket, error }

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
  TicketProduct? _selected;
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
      _products = widget.prefetchedProducts!;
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
        _products = products;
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

  void _pickProduct(TicketProduct p) {
    setState(() {
      _selected = p;
      _stage = _SheetStage.method;
    });
  }

  Future<void> _charge({required bool external}) async {
    final product = _selected;
    if (product == null || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await _svc.chargeEntrance(
        placeId: widget.placeId,
        product: product,
        paxQty: widget.paxQty,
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
        await _fetchTicket(order, product);
        return;
      }
      // Externo ainda aguardando confirmacao — confirma agora (o operador
      // atesta o recebimento ao escolher este caminho).
      final confirmed = await _svc.charge.api.confirmExternalOrder(
        orderRef: order.orderRef,
        confirmedBy: widget.confirmedBy,
      );
      if (!mounted) return;
      await _fetchTicket(confirmed, product);
    } on PayApiUnavailable {
      _fail('Pay-api offline — cobre manualmente e lance depois.');
    } on PayApiException catch (e) {
      _fail('Cobrança recusada (${e.statusCode}).');
    } catch (e) {
      _fail('Falha na cobrança: $e');
    }
  }

  Future<void> _fetchTicket(PayOrder order, TicketProduct product) async {
    try {
      final ticket = await _svc.ticketForOrder(
        placeId: widget.placeId,
        orderRef: order.orderRef,
        product: product.name,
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
          final product = _selected;
          if (product != null) {
            await _fetchTicket(order, product);
          }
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
    final product = _selected;
    if (order == null || product == null || _busy) return;
    setState(() => _busy = true);
    try {
      final fresh = await _svc.api.getOrder(order.orderRef);
      if (!mounted) return;
      if (fresh.isPaid) {
        setState(() => _busy = false);
        await _fetchTicket(fresh, product);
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '${widget.paxQty} pessoa${widget.paxQty > 1 ? 's' : ''} entraram. '
          'Cobrar entrada? (opcional)',
          style: const TextStyle(color: JalapaoTheme.textMuted),
        ),
        const SizedBox(height: 12),
        for (final p in _products)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: InkWell(
              onTap: () => _pickProduct(p),
              borderRadius: BorderRadius.circular(14),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 14,
                ),
                decoration: BoxDecoration(
                  color: JalapaoTheme.surface,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: JalapaoTheme.outline, width: 1.5),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        p.name,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                        ),
                      ),
                    ),
                    Text(
                      '${p.priceLabel}/pessoa',
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        color: JalapaoTheme.secondaryDeep,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        const SizedBox(height: 4),
        Text(
          'Total por ${widget.paxQty} pessoa${widget.paxQty > 1 ? 's' : ''}: '
          '${_brl(_products.first.priceCents * widget.paxQty)} no primeiro produto',
          style: const TextStyle(fontSize: 11, color: JalapaoTheme.textFaint),
        ),
        const SizedBox(height: 8),
        OutlinedButton(
          onPressed: () => _close(false),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(double.infinity, JalapaoTheme.minTouch),
          ),
          child: const Text('SEM COBRANÇA — SÓ REGISTRAR'),
        ),
      ],
    );
  }

  Widget _buildMethod() {
    final p = _selected!;
    final total = p.priceCents * widget.paxQty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '${p.name} × ${widget.paxQty} = ${_brl(total)}',
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 16),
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
          productLabel: _selected?.name ?? t.payload,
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

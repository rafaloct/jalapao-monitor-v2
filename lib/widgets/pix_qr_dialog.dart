/// Dialogo reutilizavel para exibir QR Code PIX (Mercado Pago) e acompanhar
/// liquidacao por polling best-effort (PAY-6 / PAY-8).
///
/// Usa `package:material_ui/material_ui.dart` e `showDialog` com
/// `barrierLabel` explicito (mesmo padrao do app sem MaterialLocalizations).
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';

enum PixQrOutcome { paid, awaiting }

/// Exibe QR PIX + copia-e-cola e faz polling de [order.orderRef] ate liquidar
/// (`PixQrOutcome.paid`) ou o operador fechar (`PixQrOutcome.awaiting`).
Future<PixQrOutcome?> showPixQrDialog(
  BuildContext context, {
  required PayOrder order,
  required String title,
  Future<PayOrder> Function(String orderRef)? pollOrder,
  Duration pollInterval = const Duration(seconds: 3),
  int maxPollAttempts = 60,
}) {
  return showDialog<PixQrOutcome>(
    context: context,
    barrierDismissible: false,
    barrierLabel: 'Pagamento PIX',
    builder: (_) => Dialog(
      backgroundColor: JalapaoTheme.background,
      insetPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: PixQrDialog(
            order: order,
            title: title,
            pollOrder: pollOrder,
            pollInterval: pollInterval,
            maxPollAttempts: maxPollAttempts,
          ),
        ),
      ),
    ),
  );
}

class PixQrDialog extends StatefulWidget {
  final PayOrder order;
  final String title;
  final Future<PayOrder> Function(String orderRef)? pollOrder;
  final Duration pollInterval;
  final int maxPollAttempts;

  const PixQrDialog({
    super.key,
    required this.order,
    required this.title,
    this.pollOrder,
    this.pollInterval = const Duration(seconds: 3),
    this.maxPollAttempts = 60,
  });

  @override
  State<PixQrDialog> createState() => _PixQrDialogState();
}

class _PixQrDialogState extends State<PixQrDialog> {
  Timer? _pollTimer;
  int _attempts = 0;
  bool _inFlight = false;
  bool _timedOut = false;
  bool _copied = false;

  @override
  void initState() {
    super.initState();
    _pollTimer = Timer.periodic(widget.pollInterval, (_) => _tick());
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _tick() async {
    if (!mounted || _inFlight || _timedOut) return;
    _attempts++;
    if (_attempts > widget.maxPollAttempts) {
      _pollTimer?.cancel();
      if (mounted) {
        setState(() => _timedOut = true);
      }
      return;
    }
    _inFlight = true;
    try {
      final fetch = widget.pollOrder ?? PayApiClient().getOrder;
      final updated = await fetch(widget.order.orderRef);
      if (!mounted) return;
      if (updated.isPaid) {
        _pollTimer?.cancel();
        Navigator.of(context).pop(PixQrOutcome.paid);
      }
    } catch (_) {
      // Polling best-effort: falhas transitorias de rede nao interrompem a espera.
    } finally {
      _inFlight = false;
    }
  }

  Future<void> _copyCode() async {
    final code = widget.order.pixQrCode;
    if (code == null || code.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: code));
    if (!mounted) return;
    setState(() => _copied = true);
  }

  void _closeAwaiting() {
    _pollTimer?.cancel();
    Navigator.of(context).pop(PixQrOutcome.awaiting);
  }

  String _brl(int cents) =>
      'R\$ ${(cents / 100).toStringAsFixed(2).replaceAll('.', ',')}';

  Widget _buildQrBody() {
    final b64 = widget.order.pixQrBase64;
    if (b64 != null && b64.isNotEmpty) {
      try {
        final bytes = base64Decode(b64);
        if (bytes.isNotEmpty) {
          return Image.memory(
            bytes,
            width: 240,
            height: 240,
            fit: BoxFit.contain,
          );
        }
      } catch (_) {}
    }
    return SelectableText(
      widget.order.pixQrCode ?? '',
      style: const TextStyle(fontSize: 12),
      textAlign: TextAlign.center,
    );
  }

  @override
  Widget build(BuildContext context) {
    final hasCopyCode = (widget.order.pixQrCode ?? '').isNotEmpty;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          widget.title,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            color: JalapaoTheme.textSync,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Total: ${_brl(widget.order.amountCents)}',
          style: const TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w800,
            color: JalapaoTheme.primaryDeep,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          widget.order.orderRef,
          style: const TextStyle(fontSize: 12, color: JalapaoTheme.textMuted),
        ),
        const SizedBox(height: 16),
        _buildQrBody(),
        const SizedBox(height: 16),
        if (hasCopyCode) ...[
          SizedBox(
            width: double.infinity,
            height: 48,
            child: OutlinedButton.icon(
              onPressed: _copyCode,
              icon: Icon(_copied ? Icons.check : Icons.copy),
              label: Text(_copied ? 'CÓDIGO PIX COPIADO' : 'COPIAR CÓDIGO PIX'),
            ),
          ),
          const SizedBox(height: 12),
        ],
        if (_timedOut)
          const Text(
            'Tempo de espera atingido — confira no extrato ou feche.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, color: JalapaoTheme.textMuted),
          )
        else
          const Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              SizedBox(
                width: 14,
                height: 14,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
              SizedBox(width: 8),
              Flexible(
                child: Text(
                  'Aguardando confirmação do pagamento…',
                  style: TextStyle(fontSize: 14, color: JalapaoTheme.textMuted),
                ),
              ),
            ],
          ),
        const SizedBox(height: 12),
        SizedBox(
          width: double.infinity,
          height: 48,
          child: TextButton(
            onPressed: _closeAwaiting,
            child: const Text('FECHAR (AGUARDANDO PIX)'),
          ),
        ),
      ],
    );
  }
}

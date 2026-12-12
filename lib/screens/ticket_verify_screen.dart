/// Tela de verificacao de tickets TLP1 (PAY-4).
///
/// Campo primeiro: tablet do operador na portaria, frequentemente offline —
/// a verificacao acontece localmente pela chave publica cacheada e o
/// desfecho e glanceable (verde/ambar) com o selo comercial obrigatorio.
/// Entrada de QR: apontar a camera (quando disponivel) ou colar o conteudo
/// — o hardware de campo varia, entao a colagem manual e sempre oferecida.
///
/// NUNCA bloqueia acesso: todo desfecho (inclusive invalido) apenas registra
/// o evento de verificacao — decisao curada D4/CURADORIA-2026-12-08.
library;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import 'package:provider/provider.dart';

import '../db/outbox_store.dart';
import '../services/payments/jlpay1.dart';
import '../services/payments/pay_api_client.dart';
import '../services/payments/ticket_check_service.dart';
import '../services/payments/ticket_local_store.dart';
import '../services/payments/ticket_verifier.dart';
import '../theme/jalapao_theme.dart';
import '../widgets/qr_scan_page.dart';
import '../widgets/screen_header.dart';
import '../utils/brt.dart';

class TicketVerifyScreen extends StatefulWidget {
  final TicketCheckService service;
  final String placeName;

  const TicketVerifyScreen({
    super.key,
    required this.service,
    this.placeName = '',
  });

  /// Fiacao canonica de campo (PAY-4): abre a verificacao com a store
  /// local Hive + pay-api + outbox. A verificacao Ed25519 offline-first
  /// e o caminho canonico sem rede; com rede, o servidor marca o uso
  /// atomico cross-device (PayApiUnavailable degrada para o local —
  /// o servico ja trata como caminho normal de campo).
  static Future<void> openLocal(
    BuildContext context, {
    required String placeName,
  }) async {
    final store = await TicketLocalStore.open();
    if (!context.mounted) return;
    final outbox = context.read<OutboxStore?>();
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => TicketVerifyScreen(
          service: TicketCheckService(
            store: store,
            api: PayApiClient(),
            outbox: outbox,
          ),
          placeName: placeName,
        ),
      ),
    );
  }

  @override
  State<TicketVerifyScreen> createState() => _TicketVerifyScreenState();
}

class _TicketVerifyScreenState extends State<TicketVerifyScreen> {
  final TextEditingController _controller = TextEditingController();
  TicketCheckResult? _result;
  bool _checking = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _verify(String raw) async {
    final text = raw.trim();
    if (text.isEmpty || _checking) return;
    setState(() => _checking = true);
    try {
      final result = await widget.service.check(text);
      if (!mounted) return;
      setState(() => _result = result);
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _scan() async {
    final value = await scanQr(context, title: 'Ler QR do comprovante');
    if (value == null || !mounted) return;
    _controller.text = value;
    await _verify(value);
  }

  Future<void> _paste() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final text = data?.text ?? '';
    if (text.isNotEmpty) {
      _controller.text = text;
      await _verify(text);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      // ScreenHeader não reserva a barra de status: SafeArea aqui, como nas
      // telas que o usam dentro do body.
      appBar: PreferredSize(
        preferredSize: Size.fromHeight(
          ScreenHeader.height + MediaQuery.paddingOf(context).top,
        ),
        child: SafeArea(
          bottom: false,
          child: ScreenHeader(
            leading: IconButton(
              tooltip: 'Voltar',
              icon: const Icon(Icons.arrow_back),
              onPressed: () => Navigator.of(context).maybePop(),
            ),
            title: const Text('Verificar ticket'),
            subtitle: Text(
              widget.placeName.isEmpty
                  ? 'Comprovante comercial'
                  : widget.placeName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildInputCard(),
          const SizedBox(height: 16),
          if (_result != null) _buildResultCard(_result!),
          const SizedBox(height: 16),
          _buildDisclaimer(),
        ],
      ),
    );
  }

  Widget _buildInputCard() {
    return Card(
      color: JalapaoTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 64,
              child: FilledButton.icon(
                onPressed: _checking ? null : _scan,
                icon: const Icon(Icons.qr_code_scanner, size: 28),
                label: const Text(
                  'LER QR COM A CÂMERA',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                style: FilledButton.styleFrom(
                  backgroundColor: JalapaoTheme.primaryDeep,
                ),
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              'Ou cole o conteúdo do QR',
              style: TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                fontSize: 16,
                fontWeight: FontWeight.w700,
                color: JalapaoTheme.textPrimary,
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _controller,
              maxLines: 3,
              minLines: 1,
              style: const TextStyle(
                fontFamily: 'monospace',
                fontSize: 15,
                color: JalapaoTheme.textPrimary,
              ),
              decoration: InputDecoration(
                hintText: 'JLPAY1:…|assinatura',
                hintStyle: const TextStyle(color: JalapaoTheme.textMuted),
                filled: true,
                fillColor: JalapaoTheme.surfaceMuted,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(8),
                ),
              ),
              onSubmitted: _verify,
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: FilledButton.icon(
                    onPressed: _checking
                        ? null
                        : () => _verify(_controller.text),
                    icon: const Icon(Icons.verified_outlined),
                    label: Text(_checking ? 'Verificando…' : 'Verificar'),
                    style: FilledButton.styleFrom(
                      backgroundColor: JalapaoTheme.secondaryDeep,
                      minimumSize: const Size(0, 48),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _checking ? null : _paste,
                    icon: const Icon(Icons.content_paste),
                    label: const Text('Colar e verificar'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: JalapaoTheme.textPrimary,
                      minimumSize: const Size(0, 48),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildResultCard(TicketCheckResult result) {
    final style = _ResultStyle.of(result.verification);
    final payload = result.payload;
    return Card(
      color: style.background,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: style.border, width: 2),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(style.icon, color: style.foreground, size: 32),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    style.title,
                    style: TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: style.foreground,
                    ),
                  ),
                ),
              ],
            ),
            if (payload != null) ...[
              const SizedBox(height: 12),
              _line('Produto', payload.product),
              _line('Ticket', payload.ticketId),
              _line('Emitido por', payload.placeId),
              _line('Válido até', _fmt(payload.validUntil)),
              const SizedBox(height: 8),
              Text(
                result.serverSide
                    ? 'Verificado no servidor (online)'
                    : 'Verificado offline neste tablet',
                style: const TextStyle(
                  fontSize: 13,
                  color: JalapaoTheme.textMuted,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _line(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 110,
            child: Text(
              label,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w600,
                color: JalapaoTheme.textMuted,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: JalapaoTheme.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  String _fmt(DateTime t) {
    final local = brtWall(t); // Brasília
    String two(int v) => v.toString().padLeft(2, '0');
    return '${two(local.day)}/${two(local.month)}/${local.year} '
        '${two(local.hour)}:${two(local.minute)}';
  }

  Widget _buildDisclaimer() {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: JalapaoTheme.surfaceMuted,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: JalapaoTheme.outline),
      ),
      child: const Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.info_outline, size: 20, color: JalapaoTheme.textMuted),
          SizedBox(width: 8),
          Expanded(
            child: Text(
              '$kCommercialDisclaimer. '
              'A verificação registra a conferência e nunca bloqueia o '
              'acesso do visitante.',
              style: TextStyle(
                fontSize: 13,
                height: 1.35,
                color: JalapaoTheme.textMuted,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ResultStyle {
  final String title;
  final IconData icon;
  final Color background;
  final Color border;
  final Color foreground;

  const _ResultStyle(
    this.title,
    this.icon,
    this.background,
    this.border,
    this.foreground,
  );

  static _ResultStyle of(TicketVerification v) {
    switch (v) {
      case TicketVerification.valid:
        return const _ResultStyle(
          'Ticket válido',
          Icons.check_circle_outline,
          Color(0xFFE6F4EA),
          Color(0xFF1F7A38),
          Color(0xFF14532D),
        );
      case TicketVerification.alreadyUsed:
        return const _ResultStyle(
          'Já utilizado',
          Icons.history,
          Color(0xFFFFF4E0),
          Color(0xFF9C6D00),
          Color(0xFF7A5200),
        );
      case TicketVerification.expired:
        return const _ResultStyle(
          'Expirado',
          Icons.timer_off_outlined,
          Color(0xFFFFF4E0),
          Color(0xFF9C6D00),
          Color(0xFF7A5200),
        );
      case TicketVerification.badSignature:
        return const _ResultStyle(
          'Assinatura não confere',
          Icons.gpp_bad_outlined,
          Color(0xFFFDECEA),
          Color(0xFFB3261E),
          Color(0xFF8C1D18),
        );
      case TicketVerification.unknownPlace:
        return const _ResultStyle(
          'Emissor desconhecido',
          Icons.help_outline,
          Color(0xFFFFF4E0),
          Color(0xFF9C6D00),
          Color(0xFF7A5200),
        );
      case TicketVerification.notJlpay1:
        return const _ResultStyle(
          'Não é um comprovante TLP1',
          Icons.qr_code_scanner,
          JalapaoTheme.surfaceMuted,
          JalapaoTheme.outline,
          JalapaoTheme.textMuted,
        );
    }
  }
}

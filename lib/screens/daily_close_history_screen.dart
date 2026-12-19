/// Histórico de fechamentos diários do estabelecimento: um cartão por dia,
/// com detalhe, impressão (diálogo do Android: impressora Wi-Fi ou salvar
/// PDF) e compartilhamento (PDF ou texto, para WhatsApp/e-mail).
///
/// Só leitura: calcular, atestar e reabrir continuam no diálogo de
/// fechamento da tela de reservas.
library;

import 'package:flutter/services.dart' show Uint8List, rootBundle;
import 'package:material_ui/material_ui.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../models/daily_close.dart';
import '../models/place.dart';
import '../providers/enterprise_provider.dart';
import '../services/enterprise/daily_close_report.dart';
import '../utils/people_text.dart';
import '../theme/jalapao_theme.dart';

class DailyCloseHistoryScreen extends StatelessWidget {
  final Place place;

  const DailyCloseHistoryScreen({super.key, required this.place});

  @override
  Widget build(BuildContext context) {
    final history = context.watch<EnterpriseProvider>().closeHistory(place.id);
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: Text('Fechamentos · ${place.name}'),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
      ),
      body: history.isEmpty
          ? const Center(
              child: Padding(
                padding: EdgeInsets.all(32),
                child: Text(
                  'Nenhum fechamento calculado ainda.\n'
                  'Na tela de reservas, toque em "Caixa" e depois em '
                  '"Calcular fechamento".',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: JalapaoTheme.textMuted, fontSize: 16),
                ),
              ),
            )
          : ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: history.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, i) =>
                  _CloseTile(close: history[i], place: place),
            ),
    );
  }
}

class _CloseTile extends StatelessWidget {
  final DailyClose close;
  final Place place;

  const _CloseTile({required this.close, required this.place});

  @override
  Widget build(BuildContext context) {
    final s = CloseSummary(close);
    final hasFail = close.hasFailFinding;
    return Material(
      color: JalapaoTheme.surface,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => _CloseDetailScreen(close: close, place: place),
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          brDate(close.closeDate),
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            color: JalapaoTheme.textPrimary,
                            fontFeatures: JalapaoTheme.tabularFigures,
                          ),
                        ),
                        const SizedBox(width: 10),
                        _StateChip(state: close.state),
                        if (hasFail) ...[
                          const SizedBox(width: 6),
                          const Icon(
                            Icons.error_outline,
                            color: JalapaoTheme.danger,
                            size: 20,
                            semanticLabel: 'Pendência que bloqueia atestar',
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${peopleCount(s.paxEntered)} · '
                      '${s.receiptsIssued == 1 ? '1 recibo' : '${s.receiptsIssued} recibos'}'
                      '${s.gaps.isEmpty ? '' : ' · faltam ${s.gaps.length}'}',
                      style: const TextStyle(color: JalapaoTheme.textMuted),
                    ),
                  ],
                ),
              ),
              Text(
                brl(s.settledCents),
                style: const TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: JalapaoTheme.textPrimary,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
              const SizedBox(width: 4),
              const Icon(Icons.chevron_right, color: JalapaoTheme.textFaint),
            ],
          ),
        ),
      ),
    );
  }
}

class _StateChip extends StatelessWidget {
  final String state;

  const _StateChip({required this.state});

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (state) {
      'attested' => (const Color(0xFFDCEFDC), JalapaoTheme.ok),
      'superseded' => (JalapaoTheme.surfaceMuted, JalapaoTheme.textFaint),
      _ => (const Color(0xFFFFF1D6), JalapaoTheme.warn),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        closeStateLabel(state),
        style: TextStyle(color: fg, fontWeight: FontWeight.w700, fontSize: 12),
      ),
    );
  }
}

class _CloseDetailScreen extends StatefulWidget {
  final DailyClose close;
  final Place place;

  const _CloseDetailScreen({required this.close, required this.place});

  @override
  State<_CloseDetailScreen> createState() => _CloseDetailScreenState();
}

class _CloseDetailScreenState extends State<_CloseDetailScreen> {
  bool _busy = false;

  String get _fileName =>
      'fechamento_${widget.close.closeDate}_${widget.place.id}.pdf';

  Future<Uint8List> _pdf() async {
    final base = pw.Font.ttf(
      await rootBundle.load('assets/fonts/Outfit-Regular.ttf'),
    );
    final bold = pw.Font.ttf(
      await rootBundle.load('assets/fonts/Outfit-Bold.ttf'),
    );
    return closeReportPdf(
      widget.close,
      placeName: widget.place.name,
      base: base,
      bold: bold,
    );
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('Não foi possível: $e')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _print() => _run(() async {
    final bytes = await _pdf();
    await Printing.layoutPdf(name: _fileName, onLayout: (_) async => bytes);
  });

  Future<void> _sharePdf() => _run(() async {
    final bytes = await _pdf();
    await Printing.sharePdf(bytes: bytes, filename: _fileName);
  });

  Future<void> _shareText() => _run(() async {
    await Share.share(
      closeReportText(widget.close, placeName: widget.place.name),
      subject:
          'Fechamento ${brDate(widget.close.closeDate)} · '
          '${widget.place.name}',
    );
  });

  @override
  Widget build(BuildContext context) {
    final text = closeReportText(widget.close, placeName: widget.place.name);
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: Text('Fechamento ${brDate(widget.close.closeDate)}'),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
      ),
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: JalapaoTheme.surface,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: SelectableText(
                  text,
                  style: const TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 15,
                    height: 1.4,
                    color: JalapaoTheme.textPrimary,
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
              child: Row(
                children: [
                  Expanded(
                    child: SizedBox(
                      height: 56,
                      child: FilledButton.icon(
                        onPressed: _busy ? null : _print,
                        icon: const Icon(Icons.print),
                        label: const Text('IMPRIMIR'),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: SizedBox(
                      height: 56,
                      child: OutlinedButton.icon(
                        onPressed: _busy ? null : _sharePdf,
                        icon: const Icon(Icons.picture_as_pdf),
                        label: const Text('ENVIAR PDF'),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: SizedBox(
                      height: 56,
                      child: OutlinedButton.icon(
                        onPressed: _busy ? null : _shareText,
                        icon: const Icon(Icons.share),
                        label: const Text('ENVIAR TEXTO'),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

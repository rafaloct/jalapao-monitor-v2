/// Relatório do fechamento diário: histórico, texto e PDF.
///
/// O fechamento continua sendo artefato derivado (`DailyCloseService`);
/// aqui só se lê e se apresenta. Imprimir/compartilhar usa PDF (diálogo de
/// impressão do Android ou app de mensagens) — não passa pela fila térmica,
/// para o próprio relatório não entrar na contagem `print` do dia.
library;

import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../models/daily_close.dart';
import '../../utils/brt.dart';

/// Uma linha por dia: a revisão vigente (não `superseded`) ou, se o dia só
/// tem revisões substituídas, a mais recente. Mais recente primeiro.
List<DailyClose> closeHistory(Iterable<DailyClose> all, String placeId) {
  final byDate = <String, DailyClose>{};
  for (final c in all.where((c) => c.placeId == placeId)) {
    final cur = byDate[c.closeDate];
    if (cur == null) {
      byDate[c.closeDate] = c;
      continue;
    }
    final curActive = cur.state != 'superseded';
    final cActive = c.state != 'superseded';
    if (cActive && !curActive) {
      byDate[c.closeDate] = c;
    } else if (cActive == curActive && c.revision > cur.revision) {
      byDate[c.closeDate] = c;
    }
  }
  return byDate.values.toList()
    ..sort((a, b) => b.closeDate.compareTo(a.closeDate));
}

/// `R$ 1.234,56`.
String brl(int cents) {
  final neg = cents < 0;
  final abs = cents.abs();
  final reais = (abs ~/ 100).toString();
  final buf = StringBuffer();
  for (var i = 0; i < reais.length; i++) {
    if (i > 0 && (reais.length - i) % 3 == 0) buf.write('.');
    buf.write(reais[i]);
  }
  final c = (abs % 100).toString().padLeft(2, '0');
  return '${neg ? '-' : ''}R\$ $buf,$c';
}

/// `YYYY-MM-DD` → `DD/MM/YYYY`.
String brDate(String isoDay) {
  final p = isoDay.split('-');
  return p.length == 3 ? '${p[2]}/${p[1]}/${p[0]}' : isoDay;
}

String closeStateLabel(String state) => switch (state) {
  'attested' => 'Atestado',
  'superseded' => 'Substituído',
  _ => 'Rascunho',
};

const _methodLabels = <String, String>{
  'pm_dinheiro': 'Dinheiro',
  'pm_pix': 'PIX',
  'pm_cartao_debito': 'Cartão débito',
  'pm_cartao_credito': 'Cartão crédito',
  'pm_conta_agencia': 'Conta agência',
  'pm_mercado_pago': 'Mercado Pago',
  'pm_externo': 'Externo',
  'pm_outro': 'Outro',
  'pm_desconhecido': 'Não informado',
};

String methodLabel(String ref) => _methodLabels[ref] ?? ref;

/// Visão tipada e segura dos totais — campos ausentes viram 0, para um
/// fechamento de versão antiga da spec não derrubar a tela.
class CloseSummary {
  CloseSummary(this.close) : _t = close.totals;

  final DailyClose close;
  final Map<String, dynamic> _t;

  Map _block(String k) => (_t[k] is Map) ? _t[k] as Map : const {};
  int _int(String b, String k) => (_block(b)[k] as num?)?.toInt() ?? 0;

  int get checkins => _int('visits', 'checkins');
  int get checkouts => _int('visits', 'checkouts');
  int get paxEntered => _int('visits', 'pax_entered');
  int get paxExited => _int('visits', 'pax_exited');
  int get paxPresent => _int('visits', 'pax_present');
  int get cancelled => _int('visits', 'cancelled');
  int get receiptsIssued => _int('receipts', 'issued');
  int get receiptsVoided => _int('receipts', 'voided');
  int get reprints => _int('receipts', 'reprint_total');
  int? get numberFirst => (_block('receipts')['number_first'] as num?)?.toInt();
  int? get numberLast => (_block('receipts')['number_last'] as num?)?.toInt();
  List<int> get gaps => [
    for (final g in (_block('receipts')['gaps'] as List?) ?? const [])
      (g as num).toInt(),
  ];
  int get settledCents => _int('payments', 'total_settled_cents');
  int get courtesy => _int('payments', 'courtesy_count');
  int get unpaidCheckouts => _int('payments', 'unpaid_checkouts');

  /// `[(rótulo, qtd, centavos)]` por forma de pagamento, maior valor primeiro.
  List<(String, int, int)> get byMethod {
    final m = _block('payments')['by_method'];
    if (m is! Map) return const [];
    final out = <(String, int, int)>[
      for (final e in m.entries)
        if (e.value is Map)
          (
            methodLabel(e.key as String),
            ((e.value as Map)['count'] as num?)?.toInt() ?? 0,
            ((e.value as Map)['cents'] as num?)?.toInt() ?? 0,
          ),
    ];
    out.sort((a, b) => b.$3.compareTo(a.$3));
    return out;
  }

  List<Map<String, dynamic>> get findings =>
      close.findings.where((f) => f['kind'] != 'legacy_mode').toList();
  List<Map<String, dynamic>> get divergences => close.divergences;
}

/// Texto simples (WhatsApp/e-mail). Sem caracteres fora do Latin-1.
String closeReportText(DailyClose close, {required String placeName}) {
  final s = CloseSummary(close);
  final b = StringBuffer()
    ..writeln('FECHAMENTO DO DIA - $placeName')
    ..writeln(
      'Data: ${brDate(close.closeDate)}  '
      '(${closeStateLabel(close.state)}, revisão ${close.revision})',
    )
    ..writeln();
  b
    ..writeln('MOVIMENTO')
    ..writeln('  Check-ins: ${s.checkins} (${s.paxEntered} pessoas)')
    ..writeln('  Check-outs: ${s.checkouts} (${s.paxExited} pessoas)')
    ..writeln('  Ainda no local: ${s.paxPresent} pessoas')
    ..writeln('  Cancelados: ${s.cancelled}')
    ..writeln()
    ..writeln('RECEBIDO: ${brl(s.settledCents)}');
  for (final (label, n, cents) in s.byMethod) {
    b.writeln('  $label: ${brl(cents)} ($n)');
  }
  if (s.courtesy > 0) b.writeln('  Cortesias: ${s.courtesy}');
  if (s.unpaidCheckouts > 0) {
    b.writeln('  Check-outs sem pagamento: ${s.unpaidCheckouts}');
  }
  b
    ..writeln()
    ..writeln('RECIBOS (série R)')
    ..writeln(
      '  Emitidos: ${s.receiptsIssued}  Cancelados: ${s.receiptsVoided}'
      '  Reimpressões: ${s.reprints}',
    );
  if (s.numberFirst != null) {
    b.writeln(
      '  Numeração: ${s.numberFirst} a ${s.numberLast}'
      '${s.gaps.isEmpty ? '' : '  FALTAM: ${s.gaps.join(', ')}'}',
    );
  }
  if (s.findings.isNotEmpty) {
    b
      ..writeln()
      ..writeln('APONTAMENTOS');
    for (final f in s.findings) {
      b.writeln('  [${f['severity']}] ${f['message']}');
    }
  }
  if (s.divergences.isNotEmpty) {
    b
      ..writeln()
      ..writeln('DIVERGÊNCIAS DECLARADAS');
    for (final d in s.divergences) {
      b.writeln('  ${d['kind']}: ${d['note']}');
    }
  }
  b.writeln();
  if (close.attestedAt != null) {
    b.writeln(
      'Atestado por ${close.attestedBy ?? '-'} em '
      '${brtStamp(close.attestedAt!)}',
    );
  } else {
    b.writeln('Rascunho - ainda não atestado.');
  }
  b
    ..writeln('Calculado em ${brtStamp(close.computedAt)} (Brasília)')
    ..writeln('Ref. ${close.closeRef}')
    ..write('Documento operacional não fiscal - Jalapão Monitor');
  return b.toString();
}

/// Texto livre (nome do local, notas, motivos) pode trazer emoji ou
/// símbolos que a fonte do PDF não tem: viram `?` em vez de quebrar.
String pdfSafe(Object? v) => String.fromCharCodes(
  '${v ?? ''}'.runes.map(
    (r) => r < 0x250 || (r >= 0x2010 && r <= 0x2026) ? r : 0x3F,
  ),
);

/// PDF A4 do fechamento. [base]/[bold]: fonte TTF do app (Outfit) — sem
/// elas usa Helvetica (só Latin-1), suficiente para testes.
Future<Uint8List> closeReportPdf(
  DailyClose close, {
  required String placeName,
  pw.Font? base,
  pw.Font? bold,
}) async {
  final s = CloseSummary(close);
  placeName = pdfSafe(placeName);
  final doc = pw.Document(
    title: 'Fechamento ${close.closeDate} - $placeName',
    author: 'Jalapão Monitor',
    theme: base == null
        ? null
        : pw.ThemeData.withFont(base: base, bold: bold ?? base),
  );
  const green = PdfColor.fromInt(0xFF9C4A1E); // JalapaoTheme.primaryDeep
  const muted = PdfColor.fromInt(0xFF5D4037); // JalapaoTheme.textMuted
  const line = PdfColor.fromInt(0xFFE0CFC9);

  pw.Widget section(String title, List<pw.Widget> children) => pw.Container(
    margin: const pw.EdgeInsets.only(top: 14),
    child: pw.Column(
      crossAxisAlignment: pw.CrossAxisAlignment.start,
      children: [
        pw.Text(
          title.toUpperCase(),
          style: pw.TextStyle(
            fontSize: 9,
            color: muted,
            fontWeight: pw.FontWeight.bold,
            letterSpacing: 1,
          ),
        ),
        pw.Divider(color: line, thickness: 0.8, height: 8),
        ...children,
      ],
    ),
  );

  pw.Widget row(String k, String v, {bool strong = false}) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 2),
    child: pw.Row(
      children: [
        pw.Expanded(child: pw.Text(k, style: const pw.TextStyle(fontSize: 11))),
        pw.Text(
          v,
          style: pw.TextStyle(
            fontSize: strong ? 13 : 11,
            fontWeight: strong ? pw.FontWeight.bold : pw.FontWeight.normal,
          ),
        ),
      ],
    ),
  );

  pw.Widget kpi(String label, String value) => pw.Expanded(
    child: pw.Container(
      padding: const pw.EdgeInsets.all(10),
      margin: const pw.EdgeInsets.only(right: 8),
      decoration: pw.BoxDecoration(
        border: pw.Border.all(color: line),
        borderRadius: pw.BorderRadius.circular(6),
      ),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(label, style: const pw.TextStyle(fontSize: 9, color: muted)),
          pw.SizedBox(height: 4),
          pw.Text(
            value,
            style: pw.TextStyle(fontSize: 18, fontWeight: pw.FontWeight.bold),
          ),
        ],
      ),
    ),
  );

  doc.addPage(
    pw.Page(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.fromLTRB(40, 36, 40, 36),
      build: (_) => pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Row(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Expanded(
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      'FECHAMENTO DO DIA',
                      style: pw.TextStyle(
                        fontSize: 10,
                        color: green,
                        fontWeight: pw.FontWeight.bold,
                        letterSpacing: 1.2,
                      ),
                    ),
                    pw.SizedBox(height: 4),
                    pw.Text(
                      placeName,
                      style: pw.TextStyle(
                        fontSize: 20,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                  ],
                ),
              ),
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.end,
                children: [
                  pw.Text(
                    brDate(close.closeDate),
                    style: pw.TextStyle(
                      fontSize: 16,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                  pw.Text(
                    '${closeStateLabel(close.state)} - revisão ${close.revision}',
                    style: const pw.TextStyle(fontSize: 10, color: muted),
                  ),
                ],
              ),
            ],
          ),
          pw.SizedBox(height: 16),
          pw.Row(
            children: [
              kpi('Recebido', brl(s.settledCents)),
              kpi('Pessoas atendidas', '${s.paxEntered}'),
              kpi('Recibos emitidos', '${s.receiptsIssued}'),
            ],
          ),
          section('Movimento', [
            row('Check-ins', '${s.checkins} (${s.paxEntered} pessoas)'),
            row('Check-outs', '${s.checkouts} (${s.paxExited} pessoas)'),
            row('Ainda no local ao fim do dia', '${s.paxPresent} pessoas'),
            row('Cancelados', '${s.cancelled}'),
          ]),
          section('Recebimentos', [
            for (final (label, n, cents) in s.byMethod)
              row('$label ($n)', brl(cents)),
            if (s.byMethod.isEmpty) row('Nenhum pagamento registrado', '-'),
            if (s.courtesy > 0) row('Cortesias', '${s.courtesy}'),
            if (s.unpaidCheckouts > 0)
              row('Check-outs sem pagamento', '${s.unpaidCheckouts}'),
            row('Total recebido', brl(s.settledCents), strong: true),
          ]),
          section('Recibos (série R)', [
            row(
              'Emitidos / cancelados',
              '${s.receiptsIssued} / ${s.receiptsVoided}',
            ),
            row('Reimpressões', '${s.reprints}'),
            if (s.numberFirst != null)
              row('Numeração', '${s.numberFirst} a ${s.numberLast}'),
            if (s.gaps.isNotEmpty)
              row('Números ausentes', s.gaps.join(', '), strong: true),
          ]),
          if (s.findings.isNotEmpty)
            section('Apontamentos', [
              for (final f in s.findings)
                pw.Bullet(
                  text: pdfSafe(f['message']),
                  style: const pw.TextStyle(fontSize: 10),
                ),
            ]),
          if (s.divergences.isNotEmpty)
            section('Divergências declaradas', [
              for (final d in s.divergences)
                pw.Bullet(
                  text: pdfSafe('${d['kind']}: ${d['note']}'),
                  style: const pw.TextStyle(fontSize: 10),
                ),
            ]),
          pw.Spacer(),
          pw.Divider(color: line),
          pw.Text(
            close.attestedAt != null
                ? 'Atestado por ${pdfSafe(close.attestedBy ?? '-')} em '
                      '${brtStamp(close.attestedAt!)} (Brasília)'
                : 'Rascunho - ainda não atestado pelo responsável.',
            style: const pw.TextStyle(fontSize: 9),
          ),
          pw.Text(
            'Calculado em ${brtStamp(close.computedAt)} (Brasília) - '
            'Ref. ${close.closeRef}',
            style: const pw.TextStyle(fontSize: 8, color: muted),
          ),
          pw.Text(
            'Documento operacional não fiscal - Jalapão Monitor',
            style: const pw.TextStyle(fontSize: 8, color: muted),
          ),
        ],
      ),
    ),
  );
  return doc.save();
}

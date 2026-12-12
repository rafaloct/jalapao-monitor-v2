import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:jalapao_monitor/models/daily_close.dart';
import 'package:jalapao_monitor/services/enterprise/daily_close_report.dart';

void main() {
  DailyClose close(
    String date, {
    String state = 'computed',
    int revision = 1,
    String place = 'p1',
    Map<String, dynamic>? totals,
  }) => DailyClose(
    id: '$date-$revision-$place',
    closeRef: 'cls_$date$revision',
    placeId: place,
    closeDate: date,
    state: state,
    revision: revision,
    totalsJson: jsonEncode(totals ?? {}),
    findingsJson: jsonEncode([
      {'kind': 'legacy_mode', 'severity': 'warn', 'message': 'legado'},
    ]),
    computedAt: DateTime.utc(2026, 12, 11, 22),
  );

  group('closeHistory', () {
    test('um por dia, vigente vence substituído, mais recente primeiro', () {
      final h = closeHistory([
        close('2026-12-09', state: 'superseded'),
        close('2026-12-09', state: 'attested', revision: 2),
        close('2026-12-11'),
        close('2026-12-10', state: 'superseded', revision: 1),
        close('2026-12-10', state: 'superseded', revision: 2),
        close('2026-12-11', place: 'outro'),
      ], 'p1');
      expect(h.map((c) => '${c.closeDate}/${c.revision}/${c.state}'), [
        '2026-12-11/1/computed',
        '2026-12-10/2/superseded',
        '2026-12-09/2/attested',
      ]);
    });
  });

  test('brl formata milhar, centavos e negativos', () {
    expect(brl(0), 'R\$ 0,00');
    expect(brl(5), 'R\$ 0,05');
    expect(brl(123456), 'R\$ 1.234,56');
    expect(brl(100000000), 'R\$ 1.000.000,00');
    expect(brl(-2550), '-R\$ 25,50');
  });

  test('texto soma por método e aponta buracos de numeração', () {
    final c = close(
      '2026-12-11',
      totals: {
        'visits': {'checkins': 3, 'pax_entered': 9, 'checkouts': 2},
        'receipts': {
          'issued': 3,
          'number_first': 1,
          'number_last': 4,
          'gaps': [3],
        },
        'payments': {
          'total_settled_cents': 15000,
          'by_method': {
            'pm_pix': {'count': 2, 'cents': 10000},
            'pm_dinheiro': {'count': 1, 'cents': 5000},
          },
        },
      },
    );
    final t = closeReportText(c, placeName: 'Anabia Café');
    expect(t, contains('Data: 11/12/2026'));
    expect(t, contains('RECEBIDO: R\$ 150,00'));
    expect(t.indexOf('PIX'), lessThan(t.indexOf('Dinheiro')));
    expect(t, contains('FALTAM: 3'));
    expect(t, isNot(contains('legado')), reason: 'legacy_mode é ruído');
  });

  test('totais ausentes (spec antiga) não derrubam o relatório', () async {
    final c = close('2026-12-11');
    expect(closeReportText(c, placeName: 'X'), contains('R\$ 0,00'));
    final pdf = await closeReportPdf(c, placeName: 'X');
    expect(String.fromCharCodes(pdf.take(5)), '%PDF-');
  });

  test('PDF com a fonte do app aceita emoji no nome sem quebrar', () async {
    final font = pw.Font.ttf(
      File('assets/fonts/Outfit-Regular.ttf')
          .readAsBytesSync()
          .buffer
          .asByteData(),
    );
    final pdf = await closeReportPdf(
      close('2026-12-11'),
      placeName: 'Café da Ana \u{1F33F} — Mateiros',
      base: font,
    );
    expect(pdf.length, greaterThan(1000));
    expect(pdfSafe('Ana \u{1F33F} — ok'), 'Ana ? — ok');
  });
}

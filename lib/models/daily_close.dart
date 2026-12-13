import 'dart:convert';

import 'package:hive/hive.dart';

part 'daily_close.g.dart';

/// Fechamento diário de um `place_id` por dia civil BRT (RES-01).
///
/// Espelho local offline-first da entidade `daily_close` da spec
/// `docs/contracts/daily-close.md` (GH-88): o fechamento é **artefato
/// derivado** dos registros do dia — nunca fonte digitada. Divergências
/// humanas entram em [divergencesJson] como declarações auditadas; a cadeia
/// de revisões (computed→attested→superseded→nova revisão) permanece
/// consultável — nada se apaga.
///
/// `inputMode` é sempre `legacy` nesta fase: as collections locais não têm
/// envelope canônico (`daily-close.md` §11) — degradação declarada.
@HiveType(typeId: 5)
class DailyClose extends HiveObject {
  /// ID do registro (15 chars alfanuméricos — compatível com `record.id`
  /// do PocketBase, igual às demais entidades locais).
  @HiveField(19)
  String id;

  /// `cls_*` — referência opaca canônica do fechamento (`close_ref` do
  /// contrato) — trafega como campo, nunca como `record.id` do PB.
  @HiveField(0)
  String closeRef;

  @HiveField(1)
  String placeId;

  /// Dia civil BRT fechado (`YYYY-MM-DD`) — com `placeId` forma a chave
  /// natural: no máximo um `daily_close` ativo por atrativo×dia.
  @HiveField(2)
  String closeDate;

  /// `computed` | `attested` | `superseded`.
  @HiveField(3)
  String state;

  /// `1` no primeiro compute; cada compute após `close.reopened` incrementa.
  @HiveField(4)
  int revision;

  /// Nº de `close.reopened` aplicados — evidência de instabilidade do dia.
  @HiveField(5)
  int reopenCount;

  /// `canonical` | `legacy` | `mixed` — sempre `legacy` nesta fase (§11).
  @HiveField(6)
  String inputMode;

  /// Totais derivados por bloco (sessions/reservations/receipts/payments/
  /// print/corrections) — JSON serializado.
  @HiveField(7)
  String totalsJson;

  /// Findings computados `[{kind, severity, message, entity_refs[]}]` —
  /// JSON serializado. `severity=fail` bloqueia attestation.
  @HiveField(8)
  String findingsJson;

  /// `close_divergence`s declaradas `[{dvg_ref, kind, expected_*, observed_*,
  /// note, recorded_at, recorded_by}]` — JSON serializado.
  @HiveField(9)
  String divergencesJson;

  /// Corte da série local usado pelo snapshot (contagens por fonte) —
  /// torna a revisão reproduzível.
  @HiveField(10)
  String eventCursorJson;

  @HiveField(11)
  DateTime computedAt;

  @HiveField(12)
  DateTime? attestedAt;

  @HiveField(13)
  String? attestedBy;

  @HiveField(14)
  DateTime? supersededAt;

  @HiveField(15)
  String? supersededBy;

  @HiveField(16)
  String? supersedeReason;

  /// Versão da spec que produziu o relatório (lineage).
  @HiveField(17)
  String specVersion;

  @HiveField(18)
  bool isSynced;

  DailyClose({
    required this.id,
    required this.closeRef,
    required this.placeId,
    required this.closeDate,
    this.state = 'computed',
    this.revision = 1,
    this.reopenCount = 0,
    this.inputMode = 'legacy',
    this.totalsJson = '{}',
    this.findingsJson = '[]',
    this.divergencesJson = '[]',
    this.eventCursorJson = '{}',
    required this.computedAt,
    this.attestedAt,
    this.attestedBy,
    this.supersededAt,
    this.supersededBy,
    this.supersedeReason,
    this.specVersion = '0.1.0',
    this.isSynced = false,
  });

  Map<String, dynamic> get totals =>
      jsonDecode(totalsJson) as Map<String, dynamic>;

  List<Map<String, dynamic>> get findings => (jsonDecode(findingsJson) as List)
      .map((e) => Map<String, dynamic>.from(e as Map))
      .toList();

  List<Map<String, dynamic>> get divergences =>
      (jsonDecode(divergencesJson) as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();

  bool get hasFailFinding => findings.any((f) => f['severity'] == 'fail');

  Map<String, dynamic> toJson() => {
    'id': id,
    'close_ref': closeRef,
    'place_id': placeId,
    'close_date': closeDate,
    'state': state,
    'revision': revision,
    'reopen_count': reopenCount,
    'input_mode': inputMode,
    'totals': jsonDecode(totalsJson),
    'findings': jsonDecode(findingsJson),
    'divergences': jsonDecode(divergencesJson),
    'event_cursor': jsonDecode(eventCursorJson),
    'computed_at': computedAt.toUtc().toIso8601String(),
    if (attestedAt != null)
      'attested_at': attestedAt!.toUtc().toIso8601String(),
    if (attestedBy != null) 'attested_by': attestedBy,
    if (supersededAt != null)
      'superseded_at': supersededAt!.toUtc().toIso8601String(),
    if (supersededBy != null) 'superseded_by': supersededBy,
    if (supersedeReason != null) 'supersede_reason': supersedeReason,
    'spec_version': specVersion,
  };

  DailyClose copyWith({
    String? state,
    int? revision,
    int? reopenCount,
    String? totalsJson,
    String? findingsJson,
    String? divergencesJson,
    String? eventCursorJson,
    DateTime? computedAt,
    DateTime? attestedAt,
    String? attestedBy,
    DateTime? supersededAt,
    String? supersededBy,
    String? supersedeReason,
    bool? isSynced,
  }) {
    return DailyClose(
      id: id,
      closeRef: closeRef,
      placeId: placeId,
      closeDate: closeDate,
      state: state ?? this.state,
      revision: revision ?? this.revision,
      reopenCount: reopenCount ?? this.reopenCount,
      inputMode: inputMode,
      totalsJson: totalsJson ?? this.totalsJson,
      findingsJson: findingsJson ?? this.findingsJson,
      divergencesJson: divergencesJson ?? this.divergencesJson,
      eventCursorJson: eventCursorJson ?? this.eventCursorJson,
      computedAt: computedAt ?? this.computedAt,
      attestedAt: attestedAt ?? this.attestedAt,
      attestedBy: attestedBy ?? this.attestedBy,
      supersededAt: supersededAt ?? this.supersededAt,
      supersededBy: supersededBy ?? this.supersededBy,
      supersedeReason: supersedeReason ?? this.supersedeReason,
      specVersion: specVersion,
      isSynced: isSynced ?? this.isSynced,
    );
  }
}

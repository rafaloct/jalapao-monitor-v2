/// Evento/programação do atrativo (EVT-1) — espelho da collection PB
/// `place_events`. O gestor cadastra ("hoje tem churrasco", "luau na praia")
/// e o painel operacional renderiza tags no dia — em baixa temporada o
/// visitante sabe o que existe sem perguntar.
library;

class PlaceEvent {
  final String eventId;
  final String placeId;
  final String title;

  /// refeicao | evento | trilha | aviso — ícone/cor próprios na tag.
  final String kind;

  /// Dia civil do atrativo (America/Sao_Paulo) como `YYYY-MM-DD` — igualdade
  /// de string, sem armadilha de timezone.
  final String eventDate;
  final String timeLabel;
  final String notes;
  final bool active;

  const PlaceEvent({
    required this.eventId,
    required this.placeId,
    required this.title,
    required this.kind,
    required this.eventDate,
    this.timeLabel = '',
    this.notes = '',
    this.active = true,
  });

  factory PlaceEvent.fromJson(Map<String, dynamic> json) => PlaceEvent(
    eventId: json['event_id'] as String? ?? '',
    placeId: json['place_id'] as String? ?? '',
    title: json['title'] as String? ?? '',
    kind: json['kind'] as String? ?? 'aviso',
    eventDate: json['event_date'] as String? ?? '',
    timeLabel: json['time_label'] as String? ?? '',
    notes: json['notes'] as String? ?? '',
    active: json['active'] as bool? ?? true,
  );

  Map<String, dynamic> toJson() => {
    'event_id': eventId,
    'place_id': placeId,
    'title': title,
    'kind': kind,
    'event_date': eventDate,
    'time_label': timeLabel,
    'notes': notes,
    'active': active,
  };

  /// Dia civil de hoje em America/Sao_Paulo (UTC-3, sem horário de verão
  /// desde 2019) — o tablet opera em UTC e o dia do atrativo é local.
  static String todayKey([DateTime? now]) {
    final sp = (now ?? DateTime.now()).toUtc().subtract(
      const Duration(hours: 3),
    );
    final y = sp.year.toString().padLeft(4, '0');
    final m = sp.month.toString().padLeft(2, '0');
    final d = sp.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  bool get isToday => active && eventDate == todayKey();
}

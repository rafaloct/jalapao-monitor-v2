/// Horário de Brasília (America/Sao_Paulo) como padrão do app — decisão do
/// mantenedor em 2026-12-11, espelho de `hub/src/lib/tz.ts`.
///
/// BRT é UTC-3 fixo (sem horário de verão desde 2019), então o cálculo não
/// depende do fuso configurado no aparelho: um tablet ou emulador em UTC
/// enxerga o mesmo "hoje" que o tablet de campo.
///
/// Duas espécies de data, nunca misturar:
/// - **instante**: quando algo aconteceu (`arrivalTime`, `issuedAt`,
///   `DateTime.now()`). Converter com [brtWall] / [brtDayKey].
/// - **data civil**: um dia do calendário (`_selectedDate`, `close_date`),
///   guardado como `DateTime(y, m, d)` cujos campos *são* o dia BRT.
///   Criar com [brtToday]; virar janela de instantes com [brtDayStart].
library;

const Duration _offset = Duration(hours: 3);

/// Relógio de parede BRT de um instante, como `DateTime` UTC cujos campos
/// (ano…minuto) são os de Brasília. Só para ler campos/formatar.
DateTime brtWall(DateTime instant) => instant.toUtc().subtract(_offset);

String _key(int y, int m, int d) =>
    '${y.toString().padLeft(4, '0')}-'
    '${m.toString().padLeft(2, '0')}-'
    '${d.toString().padLeft(2, '0')}';

/// Dia civil BRT (`YYYY-MM-DD`) de um instante.
String brtDayKey(DateTime instant) {
  final w = brtWall(instant);
  return _key(w.year, w.month, w.day);
}

/// `YYYY-MM-DD` de uma data civil (campos tomados como estão).
String civilDayKey(DateTime civil) => _key(civil.year, civil.month, civil.day);

/// Hoje em Brasília como data civil.
DateTime brtToday([DateTime? now]) {
  final w = brtWall(now ?? DateTime.now());
  return DateTime(w.year, w.month, w.day);
}

/// Instante de 00:00 BRT da data civil (= 03:00 UTC).
DateTime brtDayStart(DateTime civil) =>
    DateTime.utc(civil.year, civil.month, civil.day).add(_offset);

/// O instante cai no dia civil BRT [civil]? Janela meio-aberta [00:00, 24:00).
bool inBrtDay(DateTime? instant, DateTime civil) {
  if (instant == null) return false;
  final start = brtDayStart(civil);
  return !instant.isBefore(start) &&
      instant.isBefore(start.add(const Duration(days: 1)));
}

/// A data civil é hoje em Brasília?
bool isBrtToday(DateTime civil, [DateTime? now]) =>
    civilDayKey(civil) == brtDayKey(now ?? DateTime.now());

/// `HH:mm` em Brasília.
String brtHm(DateTime instant) {
  final w = brtWall(instant);
  return '${w.hour.toString().padLeft(2, '0')}:'
      '${w.minute.toString().padLeft(2, '0')}';
}

/// `YYYY-MM-DD HH:mm` em Brasília (campo `issued_at_brt` dos recibos).
String brtStamp(DateTime instant) => '${brtDayKey(instant)} ${brtHm(instant)}';

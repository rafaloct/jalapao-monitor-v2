import 'dart:async';
import 'dart:convert';
import 'dart:io';

import '../config/app_config.dart';

/// ACT-1 — resgate de chave de ativação trial/demo no app Flutter.
///
/// Espelha `hub/src/lib/activation-key.ts`: formato
/// `JM-XXXX-XXXX-XXXX-XXXX` (15 símbolos Crockford base32 + checksum).
/// A chave em claro só existe no campo digitado e no corpo HTTPS do
/// resgate; nunca é guardada, logada ou exibida depois do envio.
class ActivationResult {
  final String placeId;
  final String plan;
  final DateTime trialExpiresAt;

  const ActivationResult({
    required this.placeId,
    required this.plan,
    required this.trialExpiresAt,
  });

  factory ActivationResult.fromJson(Map<String, dynamic> json) {
    final placeId = json['placeId'];
    final plan = json['plan'];
    final expires = DateTime.tryParse('${json['trialExpiresAt'] ?? ''}');
    if (placeId is! String || placeId.isEmpty || expires == null) {
      throw const ActivationException('Resposta de ativação inválida.');
    }
    return ActivationResult(
      placeId: placeId,
      plan: plan is String && plan.isNotEmpty ? plan : 'trial',
      trialExpiresAt: expires,
    );
  }

  String get trialUntilLabel {
    final local = trialExpiresAt.toLocal();
    final dd = local.day.toString().padLeft(2, '0');
    final mm = local.month.toString().padLeft(2, '0');
    return 'teste até $dd/$mm';
  }
}

class ActivationException implements Exception {
  final String message;
  const ActivationException(this.message);

  @override
  String toString() => message;
}

typedef ActivationPoster =
    Future<({int statusCode, Map<String, dynamic> json})> Function(
      Uri uri,
      Map<String, String> headers,
      Map<String, dynamic> body,
    );

class ActivationService {
  static const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  static const _bodyLen = 15;
  static const _totalLen = _bodyLen + 1;

  final String hubBaseUrl;
  final ActivationPoster _poster;
  final Duration timeout;

  ActivationService({
    String? hubBaseUrl,
    ActivationPoster? poster,
    this.timeout = const Duration(seconds: 15),
  }) : hubBaseUrl = (hubBaseUrl ?? AppConfig.hubPublicUrl).replaceFirst(
         RegExp(r'/$'),
         '',
       ),
       _poster = poster ?? _httpPoster;

  /// Normaliza a chave digitada/ditada. Retorna os 16 símbolos compactos
  /// ou null quando formato/checksum não fecham.
  static String? normalizeKey(Object? input) {
    if (input is! String) return null;
    var s = input.toUpperCase().replaceAll(RegExp(r'[\s-]'), '');
    if (s.startsWith('JM')) s = s.substring(2);
    s = s.replaceAll('O', '0').replaceAll('I', '1').replaceAll('L', '1');
    if (s.length != _totalLen) return null;
    for (final ch in s.split('')) {
      if (!alphabet.contains(ch)) return null;
    }
    return _checksum(s.substring(0, _bodyLen)) == s[_bodyLen] ? s : null;
  }

  static String formatKey(String compact) {
    final groups = <String>[];
    for (var i = 0; i < compact.length; i += 4) {
      final end = i + 4 > compact.length ? compact.length : i + 4;
      groups.add(compact.substring(i, end));
    }
    return 'JM-${groups.join('-')}';
  }

  static String _checksum(String body) {
    var acc = 0;
    for (var i = 0; i < body.length; i++) {
      acc = (acc + alphabet.indexOf(body[i]) * (i + 1)) % 32;
    }
    return alphabet[acc];
  }

  Future<ActivationResult> redeem({
    required String key,
    required String authToken,
    required String deviceLabel,
  }) async {
    final compact = normalizeKey(key);
    if (compact == null) {
      throw const ActivationException(
        'Chave inválida. Confira os grupos e tente de novo.',
      );
    }
    if (authToken.trim().isEmpty) {
      throw const ActivationException(
        'Entre com a conta do atrativo antes de ativar.',
      );
    }
    final label = deviceLabel.trim().isEmpty
        ? 'app'
        : deviceLabel.trim().substring(
            0,
            deviceLabel.trim().length > 64 ? 64 : deviceLabel.trim().length,
          );

    final ({int statusCode, Map<String, dynamic> json}) response;
    try {
      response = await _poster(
        Uri.parse('$hubBaseUrl/api/ativacao'),
        {
          'Authorization': 'Bearer ${authToken.trim()}',
          'Content-Type': 'application/json',
        },
        {'key': formatKey(compact), 'deviceLabel': label},
      ).timeout(timeout);
    } on TimeoutException {
      throw const ActivationException(
        'Sem resposta do servidor. Tente de novo com sinal.',
      );
    } on SocketException {
      throw const ActivationException(
        'Sem conexão com o servidor. Tente de novo com sinal.',
      );
    } on HttpException {
      throw const ActivationException(
        'Sem conexão com o servidor. Tente de novo com sinal.',
      );
    }

    if (response.statusCode == 200) {
      return ActivationResult.fromJson(response.json);
    }
    if (response.statusCode == 401) {
      throw const ActivationException(
        'Sessão expirada. Entre de novo e ative a chave.',
      );
    }
    if (response.statusCode == 429) {
      throw const ActivationException(
        'Muitas tentativas. Aguarde um minuto e tente de novo.',
      );
    }
    if (response.statusCode >= 500) {
      throw const ActivationException(
        'Ativação indisponível agora. Tente de novo em instantes.',
      );
    }
    // O servidor responde genérico de propósito (anti-enumeração):
    // expirada, revogada, limite de aparelhos e inexistente soam igual.
    throw const ActivationException(
      'Chave não aceita. Confira a chave ou peça outra à TrioVia.',
    );
  }

  static Future<({int statusCode, Map<String, dynamic> json})> _httpPoster(
    Uri uri,
    Map<String, String> headers,
    Map<String, dynamic> body,
  ) async {
    final client = HttpClient();
    try {
      final req = await client.postUrl(uri);
      headers.forEach(req.headers.set);
      req.write(jsonEncode(body));
      final res = await req.close();
      final text = await utf8.decoder.bind(res).join();
      Map<String, dynamic> json = const {};
      if (text.trim().isNotEmpty) {
        final decoded = jsonDecode(text);
        if (decoded is Map<String, dynamic>) json = decoded;
      }
      return (statusCode: res.statusCode, json: json);
    } finally {
      client.close();
    }
  }
}

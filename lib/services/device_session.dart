import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:pocketbase/pocketbase.dart';

import '../config/app_config.dart';

/// Onde a conta do posto fica guardada. Em produção, o armazenamento seguro
/// do Android; nos testes, memória.
abstract class PostoVault {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class SecurePostoVault implements PostoVault {
  const SecurePostoVault();

  static const _ss = FlutterSecureStorage(
    aOptions: AndroidOptions(
      migrateOnAlgorithmChange: true,
      migrateWithBackup: true,
    ),
  );

  @override
  Future<String?> read(String key) => _ss.read(key: key);
  @override
  Future<void> write(String key, String value) =>
      _ss.write(key: key, value: value);
  @override
  Future<void> delete(String key) => _ss.delete(key: key);
}

class MemoryPostoVault implements PostoVault {
  final Map<String, String> data = {};
  @override
  Future<String?> read(String key) async => data[key];
  @override
  Future<void> write(String key, String value) async => data[key] = value;
  @override
  Future<void> delete(String key) async => data.remove(key);
}

/// Faz o login de fato. Separado para os testes não irem à rede.
typedef PostoAuthenticator = Future<String> Function(
  PocketBase pb,
  String email,
  String password,
);

Future<String> _pbAuthenticate(
  PocketBase pb,
  String email,
  String password,
) async {
  final res = await pb.collection('users').authWithPassword(email, password);
  final role = res.record.data['role'] as String?;
  if (!DeviceSession.allowedRoles.contains(role)) {
    pb.authStore.clear();
    throw const PostoRoleException();
  }
  return pb.authStore.token;
}

class PostoRoleException implements Exception {
  const PostoRoleException();
}

/// Conta do posto: o tablet entra uma vez com a conta `posto-NN` (papel
/// `operador`) e todo cliente PocketBase do app passa a enviar esse token.
///
/// - O e-mail e a senha ficam no armazenamento seguro para renovar o token
///   sozinho, mesmo depois de dias sem sinal: o operador do turno nunca
///   precisa saber a senha.
/// - Sem conta vinculada o app continua funcionando como antes (anônimo).
///   Só depois de todos os tablets vinculados é que as regras do servidor
///   fecham o acesso anônimo.
/// - O login de gestor ([AuthService]) é separado e continua pessoal.
class DeviceSession extends ChangeNotifier {
  DeviceSession({
    PostoVault vault = const SecurePostoVault(),
    PostoAuthenticator authenticate = _pbAuthenticate,
    DateTime Function()? now,
  }) : _vault = vault,
       _authenticate = authenticate,
       _now = now ?? DateTime.now;

  /// Instância única do app; os testes criam as suas.
  static DeviceSession instance = DeviceSession();

  /// Cliente PocketBase que envia o token do posto quando há um.
  static PocketBase client() =>
      PocketBase(AppConfig.pbUrl, authStore: instance.store);

  static const allowedRoles = {
    'operador',
    'gerente',
    'gestor',
    'coordenador',
    'admin',
  };

  static const _emailKey = 'posto_auth_email';
  static const _passwordKey = 'posto_auth_password';
  static const _tokenKey = 'posto_auth_token';

  /// Renova quando falta menos que isto para o token vencer.
  static const renewBefore = Duration(days: 2);

  final PostoVault _vault;
  final PostoAuthenticator _authenticate;
  final DateTime Function() _now;
  final AuthStore store = AuthStore();

  String? _email;
  String? _lastError;
  Future<void>? _renewing;

  String? get email => _email;
  bool get isLinked => _email != null;

  /// Token PocketBase corrente (proxy de pagamentos do Hub no web).
  String get authToken => store.token;
  String? get lastError => _lastError;

  /// Token presente e ainda não vencido.
  bool get hasValidToken {
    final exp = _expiry(store.token);
    return exp != null && exp.isAfter(_now());
  }

  /// Lê a conta guardada (início do app). Não vai à rede.
  Future<void> restore() async {
    _email = await _vault.read(_emailKey);
    final token = await _vault.read(_tokenKey);
    if (_email != null && token != null && token.isNotEmpty) {
      store.save(token, null);
    }
    notifyListeners();
  }

  /// Vincula o tablet a uma conta de posto. Devolve null se deu certo ou a
  /// mensagem para mostrar ao operador.
  Future<String?> link(String email, String password) async {
    final e = email.trim().toLowerCase();
    if (e.isEmpty || password.isEmpty) return 'Informe e-mail e senha.';
    try {
      final token = await _authenticate(
        PocketBase(AppConfig.pbUrl),
        e,
        password,
      );
      await _vault.write(_emailKey, e);
      // Web: não persistir a senha (o cofre do navegador guarda a chave
      // junto do dado). Só o token fica; ao vencer, vincula de novo.
      if (kIsWeb) {
        await _vault.delete(_passwordKey);
      } else {
        await _vault.write(_passwordKey, password);
      }
      await _vault.write(_tokenKey, token);
      store.save(token, null);
      _email = e;
      _lastError = null;
      notifyListeners();
      return null;
    } on PostoRoleException {
      return 'Esta conta não é de posto nem de gestão.';
    } on ClientException catch (err) {
      if (err.statusCode == 400 || err.statusCode == 401) {
        return 'E-mail ou senha incorretos.';
      }
      return 'Sem conexão com o servidor. Tente de novo com sinal.';
    } catch (_) {
      return 'Sem conexão com o servidor. Tente de novo com sinal.';
    }
  }

  /// Desvincula o tablet (a fila local não é afetada).
  Future<void> unlink() async {
    await _vault.delete(_emailKey);
    await _vault.delete(_passwordKey);
    await _vault.delete(_tokenKey);
    store.clear();
    _email = null;
    _lastError = null;
    notifyListeners();
  }

  /// Renova o token se está perto de vencer. Barato quando não precisa:
  /// só decodifica o token. Falha de rede não derruba nada — tenta de novo
  /// no próximo ciclo de sync.
  Future<void> ensureFresh() {
    if (!isLinked) return Future.value();
    final exp = _expiry(store.token);
    if (exp != null && exp.isAfter(_now().add(renewBefore))) {
      return Future.value();
    }
    return _renewing ??= _renew().whenComplete(() => _renewing = null);
  }

  Future<void> _renew() async {
    final email = _email;
    final password = await _vault.read(_passwordKey);
    if (email == null) return;
    if (password == null) {
      // Web sem senha persistida: sessão vencendo exige novo vínculo.
      _lastError = 'Sessão do posto vencendo. Vincule a conta de novo.';
      notifyListeners();
      return;
    }
    try {
      final token = await _authenticate(
        PocketBase(AppConfig.pbUrl),
        email,
        password,
      );
      await _vault.write(_tokenKey, token);
      store.save(token, null);
      _lastError = null;
    } on PostoRoleException {
      _lastError = 'A conta do posto perdeu o acesso. Avise a coordenação.';
    } on ClientException catch (err) {
      if (err.statusCode == 400 || err.statusCode == 401) {
        _lastError = 'A senha da conta do posto mudou. Entre de novo.';
      }
      // Outros erros (sem sinal, servidor fora): silencioso, tenta depois.
    } catch (_) {
      // Sem sinal: tenta no próximo ciclo.
    }
    notifyListeners();
  }

  static DateTime? _expiry(String token) {
    final parts = token.split('.');
    if (parts.length != 3) return null;
    try {
      final payload = jsonDecode(
        utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
      ) as Map<String, dynamic>;
      final exp = payload['exp'];
      final seconds = exp is int ? exp : int.tryParse('$exp');
      if (seconds == null) return null;
      return DateTime.fromMillisecondsSinceEpoch(seconds * 1000, isUtc: true);
    } catch (_) {
      return null;
    }
  }
}

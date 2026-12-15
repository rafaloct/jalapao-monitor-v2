/// Configurações centralizadas via --dart-define/--dart-define-from-file
/// (build-time).
///
/// Flavors Android são obrigatórios desde a #39 — `flutter run`/`build` sem
/// `--flavor staging|production` falha: o Gradle compila todas as variantes e
/// a ferramenta não localiza o APK único esperado. Uso por ambiente:
///
///   flutter run     --flavor staging \
///     --dart-define-from-file=env/staging.local.json
///   flutter build apk --release --flavor production \
///     --dart-define-from-file=env/production.local.json
///
/// Os `env/*.example.json` versionados apontam para os domínios reais
/// (docs/operations/ENVIRONMENTS.md §1.1); os `*.local.json` (gitignored) são
/// override local — backend sintético/emulador (`http://10.0.2.2:8090`).
/// Override pontual sem arquivo: `--dart-define=PB_URL=...`.
///
/// Nenhuma credencial é configurada via dart-define: autenticação do gestor
/// usa conta PocketBase individual (ACCESS_MATRIX §5, Issue #24).
class AppConfig {
  AppConfig._();

  static const String pbUrl = String.fromEnvironment(
    'PB_URL',
    defaultValue: 'http://localhost:8090',
  );

  /// Base pública do Hub — monta o QR `/fila/<queue_token>` do ticket
  /// impresso (QUEUE-01). É o domínio visto pelo celular do turista, não o
  /// endpoint interno de deploy.
  static const String hubPublicUrl = String.fromEnvironment(
    'HUB_PUBLIC_URL',
    defaultValue: 'https://jalapao.ipexdesenvolvimento.cloud',
  );

  /// Identificação do build (preenchida pelo workflow release-apk via
  /// --dart-define). Em build local fica "dev": o operador vê na tela
  /// "Sobre esta versão" que não é um APK publicado.
  static const String appVersion = String.fromEnvironment(
    'APP_VERSION',
    defaultValue: 'dev',
  );
  static const String gitSha = String.fromEnvironment(
    'GIT_SHA',
    defaultValue: 'local',
  );
  static const String buildDate = String.fromEnvironment(
    'BUILD_DATE',
    defaultValue: '',
  );
}

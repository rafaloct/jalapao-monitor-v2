/// Configurações centralizadas via --dart-define (build-time).
///
/// Uso em desenvolvimento (PocketBase local):
///   flutter run --dart-define=PB_URL=http://localhost:8090
///
/// Uso em produção (VPS):
///   flutter build apk \
///     --dart-define=PB_URL=http://SEU_VPS_IP:8090
///
/// Nenhuma credencial é configurada via dart-define: autenticação do gestor
/// usa conta PocketBase individual (ACCESS_MATRIX §5, Issue #24).
///
/// Ver: .env.example para lista completa de variáveis.
class AppConfig {
  AppConfig._();

  static const String pbUrl = String.fromEnvironment(
    'PB_URL',
    defaultValue: 'http://localhost:8090',
  );

  /// Base da API TREK (backend + hub do monitor). Usada somente quando o
  /// SyncService é instanciado via `SyncService.trek` — o caminho PocketBase
  /// continua o padrão enquanto a migração não é decidida por ADR.
  ///
  ///   flutter run --dart-define=TREK_URL=http://10.0.2.2:3001
  static const String trekUrl = String.fromEnvironment(
    'TREK_URL',
    defaultValue: 'http://localhost:3001',
  );
}

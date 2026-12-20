import 'package:flutter/foundation.dart';

/// Capacidades da plataforma corrente para a paridade web do operador.
///
/// A regra é explícita: funcionalidade sem transporte no navegador degrada
/// para um fallback nomeado, nunca some em silêncio nem finge sucesso.
/// Ver `docs/operations/FLUTTER_WEB_PARIDADE.md` para a matriz completa.
abstract final class PlatformCapabilities {
  static const bool isWeb = kIsWeb;

  /// Impressora térmica ESC/POS direta (LAN 9100, USB serial, Bluetooth
  /// SPP/BLE) exige socket/plugin nativo. No navegador os jobs ficam na
  /// fila durável e o fallback é PDF pela janela de impressão do browser
  /// (`printing`, que tem implementação web) ou reimprimir no tablet.
  static const bool directThermalPrinter = !kIsWeb;

  /// Câmera/galeria (`image_picker`), GPS (`geolocator`) e scanner QR
  /// (`mobile_scanner`) têm implementação web, mas exigem HTTPS (ou
  /// localhost) e permissão do navegador a cada origem.
  static const bool cameraGalleryGpsScanner = true;

  /// Checkout no navegador nunca chama o pay-api direto: CORS ausente e a
  /// `X-Device-Key` viraria segredo público no bundle. O caminho web é o
  /// proxy autenticado do Hub (`/api/payments/operator/...`), que injeta a
  /// chave server-side e confere o vínculo conta→place.
  static const bool checkoutViaHubProxy = kIsWeb;

  /// Senha da conta do posto não é persistida no navegador: o
  /// `flutter_secure_storage` web guarda a chave de cifra junto do dado
  /// (localStorage), o que é ofuscação, não cofre. Só o token fica; ao
  /// vencer, o operador vincula de novo.
  static const bool persistPostoPassword = !kIsWeb;

  /// Rótulo curto para diagnóstico/suporte.
  static String get label => kIsWeb ? 'web' : 'nativo';
}

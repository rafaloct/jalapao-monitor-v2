import 'bluetooth_printer_channel_common.dart';

export 'bluetooth_printer_channel_common.dart';

/// No navegador não há plugin Bluetooth térmico: o link padrão é o
/// indisponível do common (fila durável + fallback PDF/tablet).
class PluginBluetoothLink extends UnavailableBluetoothLink {
  const PluginBluetoothLink();
}

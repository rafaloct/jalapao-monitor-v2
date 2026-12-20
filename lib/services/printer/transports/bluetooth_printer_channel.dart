/// Transporte Bluetooth por plataforma: plugin térmico nativo ×
/// indisponível no navegador (SPP clássico não existe na web).
library;

export 'bluetooth_printer_channel_stub.dart'
    if (dart.library.ffi) 'bluetooth_printer_channel_io.dart'
    if (dart.library.js_interop) 'bluetooth_printer_channel_web.dart';

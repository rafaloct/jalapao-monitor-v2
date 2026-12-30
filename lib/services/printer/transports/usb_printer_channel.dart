/// Transporte USB por plataforma: `usb_serial` nativo × indisponível no
/// navegador.
library;

export 'usb_printer_channel_stub.dart'
    if (dart.library.ffi) 'usb_printer_channel_io.dart'
    if (dart.library.js_interop) 'usb_printer_channel_web.dart';

/// Transporte LAN por plataforma: socket TCP 9100 nativo × indisponível
/// no navegador (sem TCP cru na web).
library;

export 'lan_printer_channel_stub.dart'
    if (dart.library.ffi) 'lan_printer_channel_io.dart'
    if (dart.library.js_interop) 'lan_printer_channel_web.dart';

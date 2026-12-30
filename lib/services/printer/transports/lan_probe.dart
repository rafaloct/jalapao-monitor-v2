export 'lan_probe_stub.dart'
    if (dart.library.ffi) 'lan_probe_io.dart'
    if (dart.library.js_interop) 'lan_probe_stub.dart';

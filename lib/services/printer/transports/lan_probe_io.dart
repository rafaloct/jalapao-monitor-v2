import 'dart:io';

Future<Object> connectLanSocket(String host, int port, Duration timeout) =>
    Socket.connect(host, port, timeout: timeout);

void destroyLanSocket(Object socket) {
  if (socket is Socket) socket.destroy();
}

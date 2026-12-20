/// Sonda TCP da descoberta LAN — indisponível fora do nativo.
Future<Object> connectLanSocket(String host, int port, Duration timeout) async {
  throw UnsupportedError('TCP direto indisponível nesta plataforma.');
}

void destroyLanSocket(Object socket) {}

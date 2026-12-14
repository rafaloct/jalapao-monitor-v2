/// GUARD DE GRAFO — nenhuma tela pode ser órfã de navegação.
///
/// Motivação (incidente PAY-5): `MenuComandaScreen` ficou completa e
/// inalcançável por meses — a única aresta partia de `CounterScreen`
/// condicionada a `type=='restaurante'`, mas o HomeRouter nunca roteia
/// restaurante para lá (aresta fantasma). `TicketVerifyScreen` tinha grau
/// de entrada zero até no grafo estático. Telas assim passam em analyze,
/// compilam, têm testes — e nunca aparecem para o operador.
///
/// O guard monta o grafo estático de referências entre telas e faz BFS a
/// partir das raízes do `HomeRouter` em `main.dart`. Qualquer tela fora do
/// componente conexo falha o build — "não existe ponto sem nó".
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

String _classNameOf(String fileName) {
  final base = fileName.replaceAll('.dart', '');
  return base
      .split('_')
      .map((w) => w.isEmpty ? w : w[0].toUpperCase() + w.substring(1))
      .join();
}

/// Remove comentários de linha e de bloco antes de casar nomes de classe.
/// Uma menção só em comentário não é aresta de navegação: sem isso, uma tela
/// esquecida mas citada num comentário passaria pelo guard. O `//` só conta
/// no início de linha ou após espaço, para não cortar URLs dentro de strings.
String _stripComments(String src) {
  return src
      .replaceAll(RegExp(r'/\*[\s\S]*?\*/'), ' ')
      .replaceAll(RegExp(r'(^|\s)//[^\n]*', multiLine: true), r'$1');
}

void main() {
  test('comentário não cria aresta de navegação (self-test do guard)', () {
    final src = _stripComments(
      "// const OrphanScreen()\n"
      "/* MenuComandaScreen */\n"
      "final url = 'https://exemplo.org/a';\n"
      "Navigator.push(c, MaterialPageRoute(builder: (_) => const LiveScreen()));\n",
    );
    expect(RegExp(r'\bOrphanScreen\b').hasMatch(src), isFalse);
    expect(RegExp(r'\bMenuComandaScreen\b').hasMatch(src), isFalse);
    expect(RegExp(r'\bLiveScreen\b').hasMatch(src), isTrue);
    expect(src, contains('https://exemplo.org/a'));
  });

  test('toda tela de lib/screens é alcançável a partir do HomeRouter', () {
    final screensDir = Directory('lib/screens');
    final files = screensDir
        .listSync()
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'))
        .toList();

    // nome de classe de cada tela → arquivo
    final classToFile = <String, String>{};
    for (final f in files) {
      final name = f.uri.pathSegments.last;
      classToFile[_classNameOf(name)] = name;
    }

    // conteúdo de todos os dart de lib/ (telas referenciam telas, mas
    // widgets e main também são arestas válidas do grafo de navegação)
    final libFiles = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'))
        .toList();
    final sources = {
      for (final f in libFiles) f.path: _stripComments(f.readAsStringSync()),
    };

    // raízes: telas referenciadas diretamente por main.dart (HomeRouter)
    final mainSrc = _stripComments(File('lib/main.dart').readAsStringSync());
    final reachable = <String>{};
    final queue = <String>[];
    for (final cls in classToFile.keys) {
      if (RegExp(r'\b' + cls + r'\b').hasMatch(mainSrc)) {
        reachable.add(cls);
        queue.add(cls);
      }
    }
    expect(
      queue,
      isNotEmpty,
      reason: 'main.dart não referencia nenhuma tela — grafo sem raiz',
    );

    // BFS: se qualquer arquivo de lib/ alcançável referencia outra tela,
    // essa tela entra no componente. Arestas de widgets contam porque a
    // navegação real passa por eles (sheets, dialogs, headers).
    final referring = <String, List<String>>{};
    for (final cls in classToFile.keys) {
      referring[cls] = [];
      final pattern = RegExp(r'\b' + cls + r'\b');
      for (final entry in sources.entries) {
        final isSelf = entry.key.endsWith(classToFile[cls]!);
        if (!isSelf && pattern.hasMatch(entry.value)) {
          referring[cls]!.add(entry.key);
        }
      }
    }

    var progressed = true;
    while (progressed) {
      progressed = false;
      for (final cls in classToFile.keys) {
        if (reachable.contains(cls)) continue;
        // alcançável se algum referenciante já está no componente E esse
        // referenciante é ele próprio uma tela alcançável ou arquivo vivo
        // ligado a uma (widgets/services usados por telas alcançáveis).
        for (final refFile in referring[cls]!) {
          final refName = refFile.split(RegExp(r'[\/]')).last;
          final refCls = _classNameOf(refName);
          final refIsReachableScreen = reachable.contains(refCls);
          final refIsMain = refName == 'main.dart';
          // arquivos não-tela (widgets) contam se referenciam ao menos uma
          // tela alcançável — estão vivos no grafo por ela.
          var refIsLiveWidget = false;
          if (!refIsReachableScreen && !refIsMain) {
            final refSrc = sources[refFile]!;
            for (final rc in reachable) {
              if (RegExp(r'\b' + rc + r'\b').hasMatch(refSrc)) {
                refIsLiveWidget = true;
                break;
              }
            }
            // main.dart e telas alcançáveis podem importar o widget — o
            // caminho inverso (widget → tela) so existe se alguém vivo
            // usa o widget; heurística conservadora: nome do widget citado.
            if (!refIsLiveWidget) {
              final widgetCls = _classNameOf(refName);
              final wp = RegExp(r'\b' + widgetCls + r'\b');
              for (final entry in sources.entries) {
                if (entry.key == refFile) continue;
                final en = entry.key.split(RegExp(r'[\/]')).last;
                if (reachable.contains(_classNameOf(en)) &&
                    wp.hasMatch(entry.value)) {
                  refIsLiveWidget = true;
                  break;
                }
              }
            }
          }
          if (refIsReachableScreen || refIsMain || refIsLiveWidget) {
            reachable.add(cls);
            progressed = true;
            break;
          }
        }
      }
    }

    final orphans = classToFile.keys
        .where((c) => !reachable.contains(c))
        .map((c) => '$c (${classToFile[c]})')
        .toList();

    expect(
      orphans,
      isEmpty,
      reason:
          'Telas órfãs de navegação — nenhum caminho do operador chega '
          'nelas a partir do HomeRouter. Ou conecte a aresta no fluxo do '
          'tipo de atrativo correto, ou remova o código morto: $orphans',
    );
  });

  test(
    'matriz de runtime: toda aresta de consumo/verificacao e real para '
    'pelo menos um tipo que roteia para a tela hospedeira (anti-fantasma)',
    () {
      // A classe de defeito do incidente PAY-5: aresta estaticamente presente
      // mas condicionada a um type que NUNCA roteia para a tela — o guard de
      // referencias passa e o operador nunca ve o botao. Este teste extrai a
      // matriz de roteamento (Place.flowOf, usada pelo HomeRouter) e exige
      // que as arestas operacionais das telas-alvo sejam incondicionais ou
      // satisfeitas por um tipo real.
      final mainSrc = File('lib/main.dart').readAsStringSync();
      expect(
        mainSrc,
        contains('Place.flowOf('),
        reason: 'HomeRouter deixou de rotear pela matriz canônica Place.flowOf',
      );
      final placeSrc = File('lib/models/place.dart').readAsStringSync();

      // 1) Extrai os tipos de reserva da matriz (`reservationTypes`).
      final resMatch = RegExp(r'reservationTypes\s*=\s*\{([^}]*)\}')
          .firstMatch(placeSrc);
      expect(resMatch, isNotNull, reason: 'Place sem reservationTypes');
      final reservationTypes = RegExp("'([a-z_]+)'")
          .allMatches(resMatch!.group(1)!)
          .map((m) => m.group(1)!)
          .toSet();
      expect(reservationTypes, containsAll({'restaurante', 'pousada'}));

      // 2) Matriz do router: fervedouro→Dashboard, reserva→PlaceReservation,
      //    demais→Counter (default do router).
      final matrix = <String, String>{};
      matrix['fervedouro'] = 'DashboardScreen';
      for (final t in reservationTypes) {
        matrix[t] = 'PlaceReservationScreen';
      }
      for (final t in const [
        'cachoeira',
        'praia_fluvial',
        'barreira_controle',
        'atrativo_cultural',
        'camping',
        'loja',
      ]) {
        matrix[t] = 'CounterScreen';
      }

      // 3) Toda tela-alvo de balcao/reserva DEVE ter aresta de consumo
      //    incondicional: nenhum `if (...type ==` guardando MenuComandaScreen.
      for (final entry in {
        'lib/screens/counter_screen.dart': 'CounterScreen',
        'lib/screens/place_reservation_screen.dart': 'PlaceReservationScreen',
      }.entries) {
        final src = File(entry.key).readAsStringSync();
        expect(
          src,
          contains('MenuComandaScreen'),
          reason:
              '${entry.value} perdeu a aresta de consumo — os tipos '
              'que roteiam para ela ficam sem caminho de venda',
        );
        final lines = src.split('\n');
        for (var i = 0; i < lines.length; i++) {
          if (!lines[i].contains('MenuComandaScreen(')) continue;
          final window = lines.sublist(i > 8 ? i - 8 : 0, i).join('\n');
          final guarded = RegExp(r'if\s*\([^)]*type\s*==').hasMatch(window);
          expect(
            guarded,
            isFalse,
            reason:
                'aresta de consumo em ${entry.value} linha ${i + 1} esta '
                'condicionada a type — risco de aresta fantasma (incidente PAY-5). '
                'Se a condicao for reintroduzida, prove aqui que pelo menos um '
                'tipo que a satisfaz roteia para esta tela.',
          );
        }
      }

      // 4) TicketVerify: portarias (Counter/Dashboard) devem referenciar —
      //    a verificacao de ingresso e operacao de entrada, nao de consumo.
      for (final f in const [
        'lib/screens/counter_screen.dart',
        'lib/screens/dashboard_screen.dart',
      ]) {
        expect(
          File(f).readAsStringSync(),
          contains('TicketVerifyScreen'),
          reason: '$f perdeu a aresta de verificacao de tickets',
        );
      }
    },
  );
}

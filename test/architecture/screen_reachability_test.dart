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

void main() {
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
    final sources = {for (final f in libFiles) f.path: f.readAsStringSync()};

    // raízes: telas referenciadas diretamente por main.dart (HomeRouter)
    final mainSrc = File('lib/main.dart').readAsStringSync();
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
}

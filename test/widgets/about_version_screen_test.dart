import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/screens/about_version_screen.dart';
import 'package:material_ui/material_ui.dart';

/// Bundle de teste que serve o inventário real do repositório.
class _InventoryBundle extends CachingAssetBundle {
  _InventoryBundle(this.text);
  final String text;

  @override
  Future<ByteData> load(String key) async =>
      ByteData.sublistView(Uint8List.fromList(text.codeUnits));

  @override
  Future<String> loadString(String key, {bool cache = true}) async => text;
}

void main() {
  final inventory = File('docs/funcionalidades.json').readAsStringSync();

  test('inventário: só funcionalidades ativas do app, com a própria tela', () {
    final features = parseAppFeatures(inventory);
    expect(features, isNotEmpty);
    expect(features.map((f) => f.id), contains('app.sobre-versao'));
    expect(
      features.map((f) => f.id).where((id) => !id.startsWith('app.')),
      isEmpty,
    );
  });

  test('superada e de outra superfície ficam de fora', () {
    const json =
        '{"funcionalidades":['
        '{"id":"app.a","superficie":"app","nome":"A","onde":"x","status":"ativa"},'
        '{"id":"app.b","superficie":"app","nome":"B","status":"superada","superada_por":"app.a"},'
        '{"id":"hub.c","superficie":"hub","nome":"C","status":"ativa"}]}';
    expect(parseAppFeatures(json).map((f) => f.id), ['app.a']);
  });

  testWidgets('tela lista versão e funcionalidades', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: AboutVersionScreen(bundle: _InventoryBundle(inventory)),
      ),
    );
    for (int i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('Versão dev'), findsOneWidget);
    expect(find.textContaining('O que este app tem'), findsOneWidget);
    expect(
      find.byKey(const ValueKey('feature-app.selecao-local')),
      findsOneWidget,
    );
  });
}

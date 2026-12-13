import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/widgets/place_merge_dialog.dart';
import 'package:material_ui/material_ui.dart';

Place buildPlace({
  required String id,
  required String name,
  required DateTime createdAt,
}) {
  return Place(
    id: id,
    name: name,
    type: 'fervedouro',
    latitude: -10.5,
    longitude: -46.5,
    capacityTotal: 20,
    ownerName: 'Teste',
    contactPhone: '',
    status: 'active',
    isSynced: true,
    createdAt: createdAt,
  );
}

void main() {
  testWidgets('sugere o cadastro mais recente como destino', (tester) async {
    final source = buildPlace(
      id: 'oldbeijaflor001',
      name: 'Beija-Flor antigo',
      createdAt: DateTime.utc(2026, 1, 1),
    );
    final target = buildPlace(
      id: 'newbeijaflor001',
      name: 'Beija-Flor recente',
      createdAt: DateTime.utc(2026, 12, 1),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PlaceMergeDialog(source: source, candidates: [target]),
        ),
      ),
    );

    expect(find.textContaining('Beija-Flor recente'), findsOneWidget);
    expect(find.textContaining('mais recente'), findsOneWidget);
    expect(
      find.textContaining('Cadastro de origem: Beija-Flor antigo'),
      findsOneWidget,
    );
  });
}

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/place.dart';
import '../models/place_visit.dart';
import '../providers/place_provider.dart';
import '../theme/jalapao_theme.dart';
import '../theme/place_type_style.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/pax_selector.dart';
import '../widgets/screen_header.dart';

class PlaceVisitsScreen extends StatefulWidget {
  const PlaceVisitsScreen({super.key});

  @override
  State<PlaceVisitsScreen> createState() => _PlaceVisitsScreenState();
}

class _PlaceVisitsScreenState extends State<PlaceVisitsScreen> {
  String? _selectedPlaceId;
  int _selectedPaxCount = 1;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: const Text('Rastreio de Visitantes'),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
      ),
      body: Consumer<PlaceProvider>(
        builder: (context, placeProvider, _) {
          // Rastreio genérico = fluxo de contador. Fervedouro (fila → água)
          // e reservas têm telas próprias; oferecê-los aqui gravava
          // `place_visits` paralelos ao fluxo desenhado.
          final approvedPlaces = placeProvider.approvedPlaces
              .where((p) => p.flow == PlaceFlow.counter)
              .toList();
          final activeVisits = placeProvider.activeVisits;

          if (approvedPlaces.isEmpty) {
            return Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const FieldEmptyState(
                    icon: Icons.location_off,
                    title: 'Nenhum atrativo de contador aprovado',
                    subtitle:
                        'Fervedouros e reservas usam as telas próprias. '
                        'Aguarde a aprovação de atrativos pelo gestor.',
                    color: JalapaoTheme.textMuted,
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Voltar'),
                  ),
                ],
              ),
            );
          }

          final Place selectedPlace = approvedPlaces.firstWhere(
            (p) => p.id == _selectedPlaceId,
            orElse: () => approvedPlaces.first,
          );
          final effectiveId = _selectedPlaceId ?? selectedPlace.id;

          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Painel esquerdo: seletor de local + PaxSelector
              SizedBox(
                width: 360,
                child: Column(
                  children: [
                    Expanded(
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'SELECIONE O LOCAL',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 14,
                                letterSpacing: 1.1,
                                color: JalapaoTheme.primaryDeep,
                              ),
                            ),
                            const SizedBox(height: 10),
                            PlaceSelectorButton(
                              places: approvedPlaces,
                              selected: selectedPlace,
                              maxWidth: 320,
                              onSelected: (place) {
                                setState(() {
                                  _selectedPlaceId = place.id;
                                  _selectedPaxCount = 1;
                                });
                              },
                            ),
                            const SizedBox(height: 18),
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: JalapaoTheme.surface,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: JalapaoTheme.outline.withValues(
                                    alpha: 0.6,
                                  ),
                                  width: 1.5,
                                ),
                              ),
                              child: PaxSelector(
                                selectedCount: _selectedPaxCount,
                                maxPax: selectedPlace.capacityTotal > 0
                                    ? selectedPlace.capacityTotal
                                    : 30,
                                activeColor: JalapaoTheme.secondaryDeep,
                                label: PlaceTypeStyle.unitLabel(
                                  selectedPlace.type,
                                ),
                                onChanged: (v) => setState(
                                  () => _selectedPaxCount = v > 0 ? v : 1,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
                      child: SizedBox(
                        width: double.infinity,
                        height: 56,
                        child: ElevatedButton.icon(
                          onPressed: () =>
                              _registerArrival(placeProvider, effectiveId),
                          icon: const Icon(Icons.login),
                          label: const Text('Registrar Entrada'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: JalapaoTheme.ok,
                            foregroundColor: JalapaoTheme.onPrimary,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                width: 1.5,
                color: JalapaoTheme.outline.withValues(alpha: 0.6),
              ),
              // Painel direito: visitantes ativos em todos os locais
              Expanded(
                child: activeVisits.isEmpty
                    ? const FieldEmptyState(
                        icon: Icons.people_outline,
                        title: 'Nenhum visitante ativo',
                        subtitle:
                            'Use o painel ao lado para registrar chegadas.',
                        color: JalapaoTheme.secondaryDeep,
                      )
                    : ListView(
                        padding: const EdgeInsets.all(20),
                        children: [
                          Text(
                            'VISITANTES ATIVOS (${activeVisits.length})',
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                              letterSpacing: 1.1,
                              color: JalapaoTheme.secondaryDeep,
                            ),
                          ),
                          const SizedBox(height: 12),
                          for (final visit in activeVisits)
                            _VisitCard(
                              visit: visit,
                              place: approvedPlaces.firstWhere(
                                (p) => p.id == visit.placeId,
                                orElse: () => Place(
                                  id: '',
                                  name: 'Desconhecido',
                                  type: '',
                                  latitude: 0,
                                  longitude: 0,
                                  capacityTotal: 0,
                                  ownerName: '',
                                  contactPhone: '',
                                ),
                              ),
                              onExit: () =>
                                  _registerExit(placeProvider, visit.id),
                            ),
                        ],
                      ),
              ),
            ],
          );
        },
      ),
    );
  }

  Future<void> _registerArrival(
    PlaceProvider placeProvider,
    String placeId,
  ) async {
    HapticFeedback.mediumImpact();
    await placeProvider.registerArrival(
      placeId: placeId,
      paxQty: _selectedPaxCount,
    );

    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Entrada registrada: $_selectedPaxCount visitante${_selectedPaxCount > 1 ? 's' : ''}',
        ),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  Future<void> _registerExit(
    PlaceProvider placeProvider,
    String visitId,
  ) async {
    HapticFeedback.mediumImpact();
    await placeProvider.registerExit(visitId);

    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Saída registrada'),
        duration: Duration(seconds: 2),
      ),
    );
  }
}

class _VisitCard extends StatelessWidget {
  final PlaceVisit visit;
  final Place place;
  final VoidCallback onExit;

  const _VisitCard({
    required this.visit,
    required this.place,
    required this.onExit,
  });

  @override
  Widget build(BuildContext context) {
    final duration = DateTime.now().difference(visit.arrivalTime);
    final minutes = duration.inMinutes;

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: JalapaoTheme.secondaryDeep.withValues(alpha: 0.55),
          width: 1.5,
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: JalapaoTheme.cardWater,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: JalapaoTheme.secondaryDeep, width: 1.5),
            ),
            child: Text(
              '${visit.paxQty}',
              style: const TextStyle(
                fontWeight: FontWeight.w700,
                fontSize: 18,
                color: JalapaoTheme.secondaryDeep,
                fontFeatures: JalapaoTheme.tabularFigures,
              ),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  place.name,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 16,
                    color: JalapaoTheme.textPrimary,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 4),
                Text(
                  '${visit.paxQty} visitante${visit.paxQty > 1 ? 's' : ''} · $minutes min no local',
                  style: const TextStyle(
                    color: JalapaoTheme.textMuted,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    fontFeatures: JalapaoTheme.tabularFigures,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          SizedBox(
            height: 48,
            child: ElevatedButton.icon(
              onPressed: onExit,
              icon: const Icon(Icons.logout, size: 18),
              label: const Text('Registrar Saída'),
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.danger,
                foregroundColor: JalapaoTheme.onPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

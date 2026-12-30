import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/normative_capacity.dart';
import '../models/place.dart';
import '../providers/place_provider.dart';
import '../providers/visit_provider.dart';
import '../services/auth_service.dart';
import '../theme/jalapao_theme.dart';
import '../theme/place_type_style.dart';
import '../widgets/place_icon.dart';
import '../widgets/field_status_widgets.dart';
import '../widgets/screen_header.dart';
import 'about_version_screen.dart';
import 'gestor_login_screen.dart';
import 'printer_settings_screen.dart';
import '../widgets/posto_account_button.dart';

/// Exibida após o onboarding. O agente seleciona o local ativo
/// onde está posicionado. A sessão persiste até troca manual.
class SessionSelectorScreen extends StatefulWidget {
  const SessionSelectorScreen({super.key});

  @override
  State<SessionSelectorScreen> createState() => _SessionSelectorScreenState();
}

class _SessionSelectorScreenState extends State<SessionSelectorScreen> {
  bool _loading = false;

  Future<void> _selectPlace(BuildContext context, Place place) async {
    HapticFeedback.lightImpact();
    setState(() => _loading = true);
    await context.read<PlaceProvider>().setActiveSession(place.id);
    // HomeRouter reacts automatically via notifyListeners
  }

  @override
  Widget build(BuildContext context) {
    final placeProvider = context.watch<PlaceProvider>();
    final tabletId = context.select<VisitProvider, String>((vp) => vp.tabletId);
    final activePlaces = placeProvider.approvedPlaces;

    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      body: SafeArea(
        child: Column(
          children: [
            _buildHeader(tabletId),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : activePlaces.isEmpty
                  ? _buildEmptyState(placeProvider)
                  : _buildPlaceGrid(context, activePlaces, placeProvider),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader(String tabletId) {
    return ScreenHeader(
      leading: Container(
        margin: const EdgeInsets.only(right: 12),
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: JalapaoTheme.primaryDeep.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(12),
        ),
        child: const Icon(
          Icons.location_on,
          color: JalapaoTheme.primaryDeep,
          size: 26,
        ),
      ),
      title: const Text('SELECIONAR LOCAL DE MONITORAMENTO'),
      subtitle: Text(
        'Tablet: ${tabletId.isEmpty ? "não configurado" : tabletId} · Escolha o posto de campo deste turno',
      ),
      actions: [
        IconButton(
          onPressed: () => Navigator.of(
            context,
          ).push(MaterialPageRoute(builder: (_) => const AboutVersionScreen())),
          icon: const Icon(Icons.info_outline, color: JalapaoTheme.textMuted),
          tooltip: 'Sobre esta versão',
        ),
        const PostoAccountButton(),
        IconButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => const PrinterSettingsScreen()),
          ),
          icon: const Icon(Icons.print, color: JalapaoTheme.textMuted),
          tooltip: 'Impressora',
        ),
        Consumer<AuthService>(
          builder: (context, authService, _) => IconButton(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const GestorLoginScreen()),
            ),
            icon: Icon(
              Icons.admin_panel_settings,
              color: authService.isLoggedIn
                  ? JalapaoTheme.ok
                  : JalapaoTheme.textMuted,
            ),
            tooltip: 'Gestor',
          ),
        ),
      ],
    );
  }

  Widget _buildEmptyState(PlaceProvider placeProvider) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.cloud_off, color: JalapaoTheme.textFaint, size: 64),
          const SizedBox(height: 16),
          const Text(
            'Nenhum local ativo encontrado',
            style: TextStyle(
              color: JalapaoTheme.textPrimary,
              fontSize: 18,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Verifique a conexão ou aguarde aprovação do gestor',
            style: TextStyle(color: JalapaoTheme.textMuted, fontSize: 14),
          ),
          const SizedBox(height: 24),
          OutlinedButton.icon(
            onPressed: () => placeProvider.syncDownActivePlaces(),
            icon: const Icon(Icons.refresh),
            label: const Text('Tentar novamente'),
          ),
        ],
      ),
    );
  }

  Widget _buildPlaceGrid(
    BuildContext context,
    List<Place> places,
    PlaceProvider placeProvider,
  ) {
    var totalOccupancy = 0;
    var totalCapacity = 0;
    var fullCount = 0;
    var warnCount = 0;

    for (final p in places) {
      final occ = placeProvider.getCurrentOccupancy(p.id);
      final capLimit = placeProvider.effectiveInstantaneousCapacity(p);
      totalOccupancy += occ;
      totalCapacity += capLimit;
      if (capLimit > 0) {
        final r = occ / capLimit;
        if (r >= 1.0) {
          fullCount++;
        } else if (r >= 0.8) {
          warnCount++;
        }
      }
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 18, 24, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Faixa territorial glanceable (Bollenbach + Putjorn)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              color: JalapaoTheme.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: JalapaoTheme.outline.withValues(alpha: 0.6),
                width: 1.5,
              ),
            ),
            child: Wrap(
              spacing: 12,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                const Text(
                  'Toque no local onde você está posicionado hoje:',
                  style: TextStyle(
                    color: JalapaoTheme.textPrimary,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                StatusPill(
                  icon: Icons.location_on_outlined,
                  label: '${places.length} locais ativos',
                  color: JalapaoTheme.primaryDeep,
                ),
                StatusPill(
                  icon: Icons.people_outline,
                  label: totalCapacity > 0
                      ? '$totalOccupancy / $totalCapacity visitantes agora'
                      : '$totalOccupancy visitantes agora',
                  color: JalapaoTheme.secondaryDeep,
                ),
                if (fullCount > 0)
                  StatusPill(
                    icon: Icons.error,
                    label: '$fullCount lotado${fullCount > 1 ? 's' : ''}',
                    color: JalapaoTheme.danger,
                    solid: true,
                  ),
                if (warnCount > 0)
                  StatusPill(
                    icon: Icons.warning_amber_rounded,
                    label: '$warnCount em atenção',
                    color: JalapaoTheme.warn,
                  ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          Expanded(
            child: GridView.builder(
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 310,
                mainAxisSpacing: 14,
                crossAxisSpacing: 14,
                childAspectRatio: 1.48,
              ),
              itemCount: places.length,
              itemBuilder: (context, index) {
                final place = places[index];
                final int occupancy = placeProvider.getCurrentOccupancy(
                  place.id,
                );
                final effectiveCap = placeProvider.effectiveCapacityFor(place);
                return _PlaceCard(
                  place: place,
                  effectiveCapacity: effectiveCap,
                  typeLabel: PlaceTypeStyle.label(place.type),
                  unitLabel: PlaceTypeStyle.unitLabel(place.type),
                  icon: PlaceTypeStyle.icon(place.type),
                  color: PlaceTypeStyle.color(place.type),
                  onTap: () => _selectPlace(context, place),
                  currentOccupancy: occupancy,
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _PlaceCard extends StatelessWidget {
  const _PlaceCard({
    required this.place,
    required this.effectiveCapacity,
    required this.typeLabel,
    required this.unitLabel,
    required this.icon,
    required this.color,
    required this.onTap,
    this.currentOccupancy = 0,
  });

  final Place place;
  final EffectiveCapacity effectiveCapacity;
  final String typeLabel;
  final String unitLabel;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;
  final int currentOccupancy;

  @override
  Widget build(BuildContext context) {
    final capLimit = effectiveCapacity.instantaneousLimit;
    final hasCap = capLimit > 0;
    final ratio = hasCap ? (currentOccupancy / capLimit).clamp(0.0, 1.0) : 0.0;
    final occColor = JalapaoTheme.occupancyColor(currentOccupancy, capLimit);
    final isAlert = hasCap && (currentOccupancy / capLimit) >= 0.8;
    final borderColor = isAlert ? occColor : JalapaoTheme.outline;
    final statusLabel = JalapaoTheme.occupancyStatusLabel(
      currentOccupancy,
      capLimit,
    );

    return Material(
      color: JalapaoTheme.surface,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: borderColor, width: isAlert ? 2.5 : 1.5),
          ),
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  PlaceIcon(place: place, size: 40),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      typeLabel.toUpperCase(),
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: color,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.6,
                      ),
                    ),
                  ),
                  if (hasCap)
                    StatusPill(
                      label: statusLabel,
                      color: occColor,
                      solid: (currentOccupancy / capLimit) >= 1.0,
                    ),
                ],
              ),
              Text(
                place.name,
                style: const TextStyle(
                  color: JalapaoTheme.textPrimary,
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  height: 1.2,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              if (hasCap)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(
                          JalapaoTheme.occupancyIcon(
                            currentOccupancy,
                            capLimit,
                          ),
                          size: 16,
                          color: occColor,
                        ),
                        const SizedBox(width: 6),
                        Text(
                          '$currentOccupancy / $capLimit',
                          style: TextStyle(
                            color: occColor,
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            fontFeatures: JalapaoTheme.tabularFigures,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            effectiveCapacity.dailyQuota != null
                                ? '$unitLabel · cota ${effectiveCapacity.dailyQuota}/dia'
                                : unitLabel,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: JalapaoTheme.textMuted,
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: LinearProgressIndicator(
                        value: ratio,
                        minHeight: 6,
                        backgroundColor: JalapaoTheme.surfaceMuted,
                        valueColor: AlwaysStoppedAnimation<Color>(occColor),
                      ),
                    ),
                  ],
                )
              else
                Text(
                  effectiveCapacity.dailyQuota != null
                      ? 'Cota diária: ${effectiveCapacity.dailyQuota} $unitLabel/dia'
                      : currentOccupancy > 0
                      ? '$currentOccupancy $unitLabel agora · sem limite'
                      : 'Sem limite físico definido',
                  style: const TextStyle(
                    color: JalapaoTheme.textMuted,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/place.dart';
import '../providers/place_provider.dart';
import '../services/auth_service.dart';
import '../services/payments/entrance_charge_service.dart';
import '../theme/jalapao_theme.dart';
import '../theme/place_type_style.dart';
import '../widgets/place_events_dialog.dart';
import '../widgets/place_merge_dialog.dart';
import '../widgets/field_status_widgets.dart';
import 'catalog_manage_screen.dart';
import 'place_form_screen.dart';

/// Painel do Gestor — aprovação de places + monitoramento de fluxo territorial.
/// Acessível apenas após login no GestorLoginScreen.
class GestorScreen extends StatefulWidget {
  const GestorScreen({super.key});

  @override
  State<GestorScreen> createState() => _GestorScreenState();
}

class _GestorScreenState extends State<GestorScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  // Places pendentes buscados do PocketBase (podem não estar no Hive local)
  List<Map<String, dynamic>> _remotePendingPlaces = [];
  bool _loadingPending = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _loadPendingFromServer();
  }

  Future<void> _loadPendingFromServer() async {
    setState(() => _loadingPending = true);
    final authService = context.read<AuthService>();
    final pending = await authService.fetchPendingPlaces();
    if (!mounted) return;
    setState(() {
      _remotePendingPlaces = pending;
      _loadingPending = false;
    });
  }

  Future<void> _approvePlace(Map<String, dynamic> placeData) async {
    final placeProvider = context.read<PlaceProvider>();
    final authService = context.read<AuthService>();

    final placeId = placeData['id'] as String;
    final localPlace = placeProvider.allPlaces
        .where((p) => p.id == placeId)
        .firstOrNull;

    final success = localPlace != null
        ? await placeProvider.approvePlace(placeId, authService)
        : await placeProvider.approvePlaceRemote(placeData, authService);

    if (!mounted) return;
    if (success) {
      setState(
        () => _remotePendingPlaces.removeWhere((p) => p['id'] == placeId),
      );
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          success
              ? '"${placeData['name']}" aprovado com sucesso!'
              : '"${placeData['name']}" não foi aprovado no servidor.\n'
                    'Verifique a conexão e a sessão do gestor.',
        ),
        backgroundColor: success ? JalapaoTheme.ok : JalapaoTheme.warn,
        duration: Duration(seconds: success ? 3 : 5),
      ),
    );
  }

  Future<void> _rejectPlace(Map<String, dynamic> placeData) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Rejeitar local?'),
        content: Text(
          'Deseja rejeitar "${placeData['name']}"?\nO local não ficará disponível para operadores.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancelar'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: JalapaoTheme.danger,
            ),
            child: const Text(
              'Rejeitar',
              style: TextStyle(color: JalapaoTheme.onPrimary),
            ),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    final placeProvider = context.read<PlaceProvider>();
    final authService = context.read<AuthService>();
    final placeId = placeData['id'] as String;

    final localPlace = placeProvider.allPlaces
        .where((p) => p.id == placeId)
        .firstOrNull;

    final bool success = localPlace != null
        ? await placeProvider.rejectPlace(placeId, authService)
        : await placeProvider.rejectPlaceRemote(placeData, authService);

    if (!mounted) return;
    if (success) {
      setState(
        () => _remotePendingPlaces.removeWhere((p) => p['id'] == placeId),
      );
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          success
              ? '"${placeData['name']}" rejeitado.'
              : '"${placeData['name']}" não foi rejeitado no servidor.\n'
                    'Verifique a conexão e a sessão do gestor.',
        ),
        backgroundColor: success ? null : JalapaoTheme.warn,
        duration: Duration(seconds: success ? 3 : 5),
      ),
    );
  }

  Future<void> _logout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sair do painel?'),
        content: const Text('Deseja encerrar a sessão do gestor?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancelar'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sair'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;
    await context.read<AuthService>().logout();
    if (!mounted) return;
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final authService = context.watch<AuthService>();

    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Painel do Gestor',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            if ((authService.gestorName ?? '').isNotEmpty)
              Text(
                authService.gestorName!,
                style: const TextStyle(fontSize: 14),
              ),
          ],
        ),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Atualizar pendentes',
            onPressed: _loadPendingFromServer,
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: ElevatedButton.icon(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const PlaceFormScreen()),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.onPrimary,
                foregroundColor: JalapaoTheme.primaryDeep,
                padding: const EdgeInsets.symmetric(horizontal: 14),
              ),
              icon: const Icon(Icons.add_location_alt, size: 20),
              label: const Text(
                'Novo Local',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ),
          const SizedBox(width: 4),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Sair',
            onPressed: _logout,
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          labelColor: JalapaoTheme.onPrimary,
          unselectedLabelColor: const Color(0xCCFFFFFF),
          indicatorColor: JalapaoTheme.onPrimary,
          indicatorWeight: 3,
          tabs: [
            Tab(
              text: 'PENDENTES',
              icon: Badge(
                label: Text('${_remotePendingPlaces.length}'),
                isLabelVisible: _remotePendingPlaces.isNotEmpty,
                child: const Icon(Icons.pending_actions, size: 18),
              ),
            ),
            const Tab(text: 'ATIVOS', icon: Icon(Icons.check_circle, size: 18)),
            const Tab(text: 'MONITORAR', icon: Icon(Icons.analytics, size: 18)),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildPendingTab(),
          _buildActiveTab(),
          _buildMonitoringTab(),
        ],
      ),
    );
  }

  // ── Tab 1: Places Pendentes ──────────────────────────
  Widget _buildPendingTab() {
    return Consumer<PlaceProvider>(
      builder: (context, placeProvider, _) {
        final remoteIds = _remotePendingPlaces
            .map((p) => p['id'] as String)
            .toSet();

        final localOnlyPending = placeProvider.pendingPlaces
            .where((p) => !remoteIds.contains(p.id))
            .map((p) => <String, dynamic>{...p.toJson(), '_localOnly': true})
            .toList();

        final allPending = [...localOnlyPending, ..._remotePendingPlaces];

        if (_loadingPending && allPending.isEmpty) {
          return const Center(child: CircularProgressIndicator());
        }

        if (allPending.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const FieldEmptyState(
                  icon: Icons.check_circle_outline,
                  title: 'Nenhum local pendente de aprovação',
                  subtitle: 'Todos os cadastros recebidos já foram revisados.',
                  color: JalapaoTheme.ok,
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: _loadPendingFromServer,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Atualizar'),
                ),
              ],
            ),
          );
        }

        return RefreshIndicator(
          onRefresh: _loadPendingFromServer,
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 960),
              child: ListView.builder(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 88),
                itemCount: allPending.length,
                itemBuilder: (context, index) {
                  final placeData = allPending[index];
                  final isLocalOnly = placeData['_localOnly'] == true;
                  return _PendingPlaceCard(
                    placeData: placeData,
                    isLocalOnly: isLocalOnly,
                    onApprove: () => _approvePlace(placeData),
                    onReject: () => _rejectPlace(placeData),
                  );
                },
              ),
            ),
          ),
        );
      },
    );
  }

  // ── Tab 2: Places Ativos ─────────────────────────────
  Widget _buildActiveTab() {
    return Consumer<PlaceProvider>(
      builder: (context, placeProvider, _) {
        final active = placeProvider.approvedPlaces;

        if (active.isEmpty) {
          return const FieldEmptyState(
            icon: Icons.location_off,
            title: 'Nenhum local ativo',
            subtitle:
                'Aprove locais na aba "PENDENTES" para ativá-los em campo.',
            color: JalapaoTheme.textMuted,
          );
        }

        final today = DateTime.now();

        return Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1080),
            child: ListView.builder(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 88),
              itemCount: active.length,
              itemBuilder: (context, index) {
                final place = active[index];
                final occupancy = placeProvider.getCurrentOccupancy(place.id);
                final avgStay = placeProvider.getAverageStay(place.id);
                final todayList = placeProvider
                    .visitsByPlace(place.id)
                    .where(
                      (v) =>
                          v.arrivalTime.year == today.year &&
                          v.arrivalTime.month == today.month &&
                          v.arrivalTime.day == today.day,
                    );
                final todayVisits = todayList.length;
                final todayPax = todayList.fold<int>(0, (s, v) => s + v.paxQty);

                return _ActivePlaceCard(
                  place: place,
                  effectiveCapacity: placeProvider
                      .effectiveInstantaneousCapacity(place),
                  occupancy: occupancy,
                  avgStayMinutes: avgStay,
                  todayVisits: todayVisits,
                  todayPax: todayPax,
                );
              },
            ),
          ),
        );
      },
    );
  }

  // ── Tab 3: Monitoramento Territorial (Sarigiannidis + Putjorn + Bollenbach) ──
  Widget _buildMonitoringTab() {
    return Consumer<PlaceProvider>(
      builder: (context, placeProvider, _) {
        final active = placeProvider.approvedPlaces;
        final todayVisitors = placeProvider.totalPlaceVisitorsToday;

        if (active.isEmpty) {
          return const FieldEmptyState(
            icon: Icons.analytics_outlined,
            title: 'Sem locais para monitorar',
            subtitle:
                'Aprove locais para acompanhar ocupação e pressão diária.',
            color: JalapaoTheme.textMuted,
          );
        }

        var totalOccupancy = 0;
        var totalCapacity = 0;
        var alertPlaces = 0;
        final Map<String, List<Place>> byType = {};

        for (final place in active) {
          final occ = placeProvider.getCurrentOccupancy(place.id);
          final capLimit = placeProvider.effectiveInstantaneousCapacity(place);
          totalOccupancy += occ;
          totalCapacity += capLimit;
          if (capLimit > 0 && occ / capLimit >= 0.8) {
            alertPlaces++;
          }
          byType.putIfAbsent(place.type, () => []).add(place);
        }

        final occPct = totalCapacity > 0
            ? ((totalOccupancy / totalCapacity) * 100).round()
            : 0;
        final double? pressureRatio = totalCapacity > 0
            ? todayVisitors / totalCapacity
            : null;
        final occColor = JalapaoTheme.occupancyColor(
          totalOccupancy,
          totalCapacity,
        );

        return Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1120),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 88),
              children: [
                // KPIs de gestão ambiental e carga (Sarigiannidis 2024/2025 + Putjorn 2025)
                Row(
                  children: [
                    Expanded(
                      child: _SummaryCard(
                        label: 'OCUPAÇÃO AGORA',
                        value: totalCapacity > 0
                            ? '$totalOccupancy / $totalCapacity'
                            : '$totalOccupancy',
                        detail: totalCapacity > 0
                            ? '$occPct% da capacidade física'
                            : 'Sem limite configurado',
                        icon: JalapaoTheme.occupancyIcon(
                          totalOccupancy,
                          totalCapacity,
                        ),
                        color: occColor,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _SummaryCard(
                        label: 'VISITAS ÷ CAPACIDADE',
                        value: pressureRatio != null
                            ? '${pressureRatio.toStringAsFixed(1).replaceAll('.', ',')}×'
                            : '--',
                        detail: '$todayVisitors visitantes hoje',
                        icon: Icons.speed,
                        color: JalapaoTheme.secondaryDeep,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _SummaryCard(
                        label: 'ATENÇÃO / LOTADOS',
                        value: '$alertPlaces / ${active.length}',
                        detail: alertPlaces > 0
                            ? 'Locais com 80% ou mais da capacidade'
                            : 'Todos dentro do limite',
                        icon: alertPlaces > 0
                            ? Icons.warning_amber_rounded
                            : Icons.check_circle,
                        color: alertPlaces > 0
                            ? JalapaoTheme.warn
                            : JalapaoTheme.ok,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 20),

                // Por tipo de place
                ...byType.entries.map((entry) {
                  return _PlaceTypeSection(
                    type: entry.key,
                    places: entry.value,
                    placeProvider: placeProvider,
                  );
                }),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }
}

// ── Widgets auxiliares ───────────────────────────────────

class _PendingPlaceCard extends StatelessWidget {
  final Map<String, dynamic> placeData;
  final bool isLocalOnly;
  final VoidCallback onApprove;
  final VoidCallback onReject;

  const _PendingPlaceCard({
    required this.placeData,
    required this.isLocalOnly,
    required this.onApprove,
    required this.onReject,
  });

  @override
  Widget build(BuildContext context) {
    final name = placeData['name'] ?? 'Sem nome';
    final type = (placeData['type'] ?? '') as String;
    final capacity = placeData['capacity_total'] ?? 0;
    final owner = placeData['owner_name'] ?? '';
    final lat = placeData['latitude'];
    final lng = placeData['longitude'];
    final typeColor = PlaceTypeStyle.color(type);

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isLocalOnly ? JalapaoTheme.info : JalapaoTheme.warn,
          width: 2,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              StatusPill(
                label: isLocalOnly ? 'AGUARDANDO SYNC' : 'PENDENTE',
                color: isLocalOnly ? JalapaoTheme.info : JalapaoTheme.warn,
                solid: !isLocalOnly,
              ),
              const Spacer(),
              StatusPill(
                icon: PlaceTypeStyle.icon(type),
                label: PlaceTypeStyle.label(type),
                color: typeColor,
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            '$name',
            style: const TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w700,
              color: JalapaoTheme.textPrimary,
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 16,
            runSpacing: 6,
            children: [
              _metaItem(Icons.person, '$owner'),
              _metaItem(
                Icons.groups,
                'Limite: $capacity ${PlaceTypeStyle.unitLabel(type)}',
              ),
              if (lat != null && lng != null)
                _metaItem(
                  Icons.location_on,
                  '${(lat as num).toStringAsFixed(4)}, ${(lng as num).toStringAsFixed(4)}',
                ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 50,
                  child: OutlinedButton.icon(
                    onPressed: onReject,
                    icon: const Icon(Icons.close, color: JalapaoTheme.danger),
                    label: const Text(
                      'Rejeitar',
                      style: TextStyle(color: JalapaoTheme.danger),
                    ),
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(
                        color: JalapaoTheme.danger,
                        width: 2,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                flex: 2,
                child: SizedBox(
                  height: 50,
                  child: ElevatedButton.icon(
                    onPressed: onApprove,
                    icon: const Icon(
                      Icons.check,
                      color: JalapaoTheme.onPrimary,
                    ),
                    label: const Text(
                      'Aprovar',
                      style: TextStyle(color: JalapaoTheme.onPrimary),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: JalapaoTheme.ok,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _metaItem(IconData icon, String text) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: JalapaoTheme.textMuted),
        const SizedBox(width: 4),
        Text(
          text,
          style: const TextStyle(
            fontSize: 14,
            color: JalapaoTheme.textMuted,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}

class _ActivePlaceCard extends StatelessWidget {
  final Place place;
  final int effectiveCapacity;
  final int occupancy;
  final double? avgStayMinutes;
  final int todayVisits;
  final int todayPax;

  const _ActivePlaceCard({
    required this.place,
    required this.effectiveCapacity,
    required this.occupancy,
    this.avgStayMinutes,
    required this.todayVisits,
    required this.todayPax,
  });

  @override
  Widget build(BuildContext context) {
    final ratio = effectiveCapacity > 0 ? occupancy / effectiveCapacity : 0.0;
    final color = JalapaoTheme.occupancyColor(occupancy, effectiveCapacity);
    final statusLabel = JalapaoTheme.occupancyStatusLabel(
      occupancy,
      effectiveCapacity,
    );
    final double? pressure = effectiveCapacity > 0
        ? todayPax / effectiveCapacity
        : null;

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: ratio >= 0.8 ? color : JalapaoTheme.outline,
          width: ratio >= 0.8 ? 2 : 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                PlaceTypeStyle.icon(place.type),
                color: PlaceTypeStyle.color(place.type),
                size: 22,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  place.name,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                    color: JalapaoTheme.textPrimary,
                  ),
                ),
              ),
              StatusPill(
                label: '$occupancy / $effectiveCapacity · $statusLabel',
                color: color,
                solid: ratio >= 1.0,
              ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: ratio.clamp(0.0, 1.0),
              backgroundColor: JalapaoTheme.surfaceMuted,
              valueColor: AlwaysStoppedAnimation<Color>(color),
              minHeight: 7,
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _StatChip(icon: Icons.today, label: 'Hoje: $todayVisits grupos'),
              if (pressure != null)
                _StatChip(
                  icon: Icons.speed,
                  label:
                      '${pressure.toStringAsFixed(1).replaceAll('.', ',')}× a capacidade',
                ),
              if (avgStayMinutes != null)
                _StatChip(
                  icon: Icons.timer,
                  label: 'Média: ${avgStayMinutes!.toStringAsFixed(0)}min',
                ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            alignment: WrapAlignment.end,
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: () => PlaceEventsDialog.open(
                  context,
                  placeId: place.id,
                  placeName: place.name,
                ),
                icon: const Icon(Icons.event, size: 18),
                label: const Text('EVENTOS'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: JalapaoTheme.secondaryDeep,
                  side: const BorderSide(color: JalapaoTheme.secondaryDeep),
                  minimumSize: const Size(0, 40),
                ),
              ),
              OutlinedButton.icon(
                onPressed: () => showPlaceMergeDialog(context, source: place),
                icon: const Icon(Icons.merge_type, size: 18),
                label: const Text('CONSOLIDAR'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: JalapaoTheme.warn,
                  side: const BorderSide(color: JalapaoTheme.warn),
                  minimumSize: const Size(0, 40),
                ),
              ),
              OutlinedButton.icon(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => CatalogManageScreen(
                      placeId: place.id,
                      placeName: place.name,
                      placeType: place.type,
                      naturatinsManaged:
                          EntranceChargeService.isNaturatinsManaged(
                            place,
                            normativeEntries: context
                                .read<PlaceProvider>()
                                .normativeCapacities,
                          ),
                    ),
                  ),
                ),
                icon: const Icon(Icons.inventory_2_outlined, size: 18),
                label: const Text('CATÁLOGO'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: JalapaoTheme.primaryDeep,
                  side: const BorderSide(color: JalapaoTheme.primaryDeep),
                  minimumSize: const Size(0, 40),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _StatChip extends StatelessWidget {
  final IconData icon;
  final String label;

  const _StatChip({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: JalapaoTheme.surfaceMuted,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: JalapaoTheme.textMuted),
          const SizedBox(width: 5),
          Text(
            label,
            style: const TextStyle(
              fontSize: 14,
              color: JalapaoTheme.textPrimary,
              fontWeight: FontWeight.w600,
              fontFeatures: JalapaoTheme.tabularFigures,
            ),
          ),
        ],
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  final String label;
  final String value;
  final String detail;
  final IconData icon;
  final Color color;

  const _SummaryCard({
    required this.label,
    required this.value,
    required this.detail,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color, width: 2),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, color: color, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  label,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.7,
                    color: JalapaoTheme.textMuted,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            value,
            style: TextStyle(
              fontSize: 28,
              fontWeight: FontWeight.w700,
              color: color,
              fontFeatures: JalapaoTheme.tabularFigures,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            detail,
            style: const TextStyle(
              fontSize: 14,
              color: JalapaoTheme.textMuted,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

/// Seção de monitoramento por tipo de place
class _PlaceTypeSection extends StatelessWidget {
  final String type;
  final List<Place> places;
  final PlaceProvider placeProvider;

  const _PlaceTypeSection({
    required this.type,
    required this.places,
    required this.placeProvider,
  });

  @override
  Widget build(BuildContext context) {
    final typeColor = PlaceTypeStyle.color(type);
    final totalCapacity = places.fold<int>(
      0,
      (sum, p) => sum + placeProvider.effectiveInstantaneousCapacity(p),
    );
    final totalOccupancy = places.fold<int>(
      0,
      (sum, p) => sum + placeProvider.getCurrentOccupancy(p.id),
    );
    final today = DateTime.now();
    final todayPax = places.fold<int>(0, (sum, p) {
      return sum +
          placeProvider
              .visitsByPlace(p.id)
              .where(
                (v) =>
                    v.arrivalTime.year == today.year &&
                    v.arrivalTime.month == today.month &&
                    v.arrivalTime.day == today.day,
              )
              .fold<int>(0, (s, v) => s + v.paxQty);
    });
    final double? pressure = totalCapacity > 0
        ? todayPax / totalCapacity
        : null;

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: JalapaoTheme.outline.withValues(alpha: 0.6),
          width: 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(PlaceTypeStyle.icon(type), color: typeColor, size: 22),
              const SizedBox(width: 8),
              Text(
                PlaceTypeStyle.pluralLabel(type),
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: JalapaoTheme.textPrimary,
                ),
              ),
              const Spacer(),
              _StatChip(
                icon: Icons.people,
                label:
                    '$totalOccupancy / $totalCapacity ${PlaceTypeStyle.unitLabel(type)}',
              ),
              if (pressure != null) ...[
                const SizedBox(width: 8),
                _StatChip(
                  icon: Icons.speed,
                  label:
                      '${pressure.toStringAsFixed(1).replaceAll('.', ',')}× a capacidade',
                ),
              ],
            ],
          ),
          const SizedBox(height: 12),
          ...places.map((place) {
            final occ = placeProvider.getCurrentOccupancy(place.id);
            final capLimit = placeProvider.effectiveInstantaneousCapacity(
              place,
            );
            final ratio = capLimit > 0 ? occ / capLimit : 0.0;
            final color = JalapaoTheme.occupancyColor(occ, capLimit);
            final status = JalapaoTheme.occupancyStatusLabel(occ, capLimit);

            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                children: [
                  Icon(
                    JalapaoTheme.occupancyIcon(occ, capLimit),
                    size: 18,
                    color: color,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      place.name,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: JalapaoTheme.textPrimary,
                      ),
                    ),
                  ),
                  StatusPill(label: status, color: color, solid: ratio >= 1.0),
                  const SizedBox(width: 12),
                  SizedBox(
                    width: 68,
                    child: Text(
                      '$occ / $capLimit',
                      textAlign: TextAlign.right,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: color,
                        fontFeatures: JalapaoTheme.tabularFigures,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  SizedBox(
                    width: 130,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: LinearProgressIndicator(
                        value: ratio.clamp(0.0, 1.0),
                        backgroundColor: JalapaoTheme.surfaceMuted,
                        valueColor: AlwaysStoppedAnimation<Color>(color),
                        minHeight: 8,
                      ),
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }
}

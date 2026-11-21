import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/visit.dart';
import '../providers/visit_provider.dart';
import '../theme/jalapao_theme.dart';
import '../widgets/field_status_widgets.dart';

class HistoryScreen extends StatelessWidget {
  const HistoryScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => Navigator.pop(context),
        ),
        title: const Text(
          'Histórico de Hoje',
          style: TextStyle(fontWeight: FontWeight.w700),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16, top: 6, bottom: 6),
            child: ElevatedButton.icon(
              onPressed: () => context.read<VisitProvider>().exportCsv(),
              icon: const Icon(Icons.share, size: 18),
              label: const Text('EXPORTAR CSV'),
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.onPrimary,
                foregroundColor: JalapaoTheme.primaryDeep,
              ),
            ),
          ),
        ],
      ),
      body: Consumer<VisitProvider>(
        builder: (context, provider, _) {
          final visits = provider.historyVisits;

          if (visits.isEmpty) {
            return const FieldEmptyState(
              icon: Icons.history,
              title: 'Nenhuma visita registrada hoje',
              subtitle: 'Os grupos registrados na fila e na água aparecem aqui automaticamente.',
              color: JalapaoTheme.primaryDeep,
            );
          }

          final totalPax = visits.fold<int>(0, (s, v) => s + v.paxQty);
          final inQueue = visits.where((v) => v.status == 'fila').length;
          final inWater = visits.where((v) => v.status == 'agua').length;
          final concluded = visits
              .where((v) => v.status == 'concluido')
              .toList();
          final pendingSync = visits.where((v) => !v.isSynced).length;

          final durations = concluded
              .where((v) => v.entryTime != null && v.exitTime != null)
              .map((v) => v.exitTime!.difference(v.entryTime!).inMinutes)
              .toList();
          final String avgStay = durations.isEmpty
              ? '--'
              : '${(durations.reduce((a, b) => a + b) / durations.length).round()} min';

          return Column(
            children: [
              // Resumo diário honesto (Alderighi/MONTUR 2025)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 12,
                ),
                decoration: const BoxDecoration(
                  color: JalapaoTheme.surface,
                  border: Border(
                    bottom: BorderSide(color: JalapaoTheme.outline, width: 1.5),
                  ),
                ),
                child: Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  children: [
                    StatusPill(
                      icon: Icons.people,
                      label:
                          '$totalPax visitantes (${visits.length} registros)',
                      color: JalapaoTheme.textPrimary,
                    ),
                    StatusPill(
                      icon: Icons.groups,
                      label: 'Fila: $inQueue',
                      color: JalapaoTheme.primaryDeep,
                    ),
                    StatusPill(
                      icon: Icons.water,
                      label: 'Na água: $inWater',
                      color: JalapaoTheme.secondaryDeep,
                    ),
                    StatusPill(
                      icon: Icons.check_circle_outline,
                      label: 'Concluídos: ${concluded.length}',
                      color: JalapaoTheme.ok,
                    ),
                    StatusPill(
                      icon: Icons.timer_outlined,
                      label: 'Banho médio: $avgStay',
                      color: JalapaoTheme.secondaryDeep,
                    ),
                    StatusPill(
                      icon: pendingSync > 0
                          ? Icons.cloud_upload_outlined
                          : Icons.cloud_done_outlined,
                      label: pendingSync > 0
                          ? '$pendingSync pendente${pendingSync > 1 ? 's' : ''} de sync'
                          : 'Tudo sincronizado',
                      color: pendingSync > 0
                          ? JalapaoTheme.warn
                          : JalapaoTheme.ok,
                    ),
                  ],
                ),
              ),
              Expanded(
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 1080),
                    child: ListView.builder(
                      padding: const EdgeInsets.all(20),
                      itemCount: visits.length,
                      itemBuilder: (context, index) =>
                          _buildHistoryCard(visits[index]),
                    ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildHistoryCard(Visit visit) {
    final timeFormat = DateFormat('HH:mm');
    final duration = visit.entryTime != null && visit.exitTime != null
        ? visit.exitTime!.difference(visit.entryTime!)
        : null;

    // Cores coerentes com DashboardScreen: Terra=Fila, Fervedouro=Água, Verde=Concluído
    final Color statusColor;
    final String statusText;
    final IconData statusIcon;
    switch (visit.status) {
      case 'fila':
        statusColor = JalapaoTheme.primaryDeep;
        statusText = 'NA FILA';
        statusIcon = Icons.groups;
        break;
      case 'agua':
        statusColor = JalapaoTheme.secondaryDeep;
        statusText = 'NA ÁGUA';
        statusIcon = Icons.water;
        break;
      default:
        statusColor = JalapaoTheme.ok;
        statusText = 'CONCLUÍDO';
        statusIcon = Icons.check_circle_outline;
    }

    final hasName = visit.groupName != null && visit.groupName!.isNotEmpty;
    final hasOrigin = visit.originCity != null && visit.originCity!.isNotEmpty;

    return Card(
      color: JalapaoTheme.surface,
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: statusColor.withValues(alpha: 0.65),
          width: 1.5,
        ),
      ),
      child: ExpansionTile(
        leading: Container(
          width: 52,
          height: 52,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: statusColor.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: statusColor, width: 1.5),
          ),
          child: Text(
            '${visit.paxQty}',
            style: TextStyle(
              color: statusColor,
              fontWeight: FontWeight.w700,
              fontSize: 20,
              fontFeatures: JalapaoTheme.tabularFigures,
            ),
          ),
        ),
        title: Row(
          children: [
            Expanded(
              child: Text(
                hasName
                    ? '${visit.groupName!} · Chegada ${timeFormat.format(visit.arrivalTime)}'
                    : 'Chegada: ${timeFormat.format(visit.arrivalTime)}',
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  color: JalapaoTheme.textPrimary,
                  fontWeight: FontWeight.w700,
                  fontSize: 16,
                  fontFeatures: JalapaoTheme.tabularFigures,
                ),
              ),
            ),
            const SizedBox(width: 8),
            StatusPill(icon: statusIcon, label: statusText, color: statusColor),
          ],
        ),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Wrap(
            spacing: 12,
            children: [
              if (hasOrigin)
                Text(
                  'Origem: ${visit.originCity!}',
                  style: const TextStyle(
                    color: JalapaoTheme.textMuted,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              Text(
                visit.isSynced ? 'Sync: OK' : 'Sync: Pendente no tablet',
                style: TextStyle(
                  color: visit.isSynced ? JalapaoTheme.ok : JalapaoTheme.warn,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
        childrenPadding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              _buildDetail('Chegada', timeFormat.format(visit.arrivalTime)),
              _buildDetail(
                'Entrada',
                visit.entryTime != null
                    ? timeFormat.format(visit.entryTime!)
                    : '--:--',
              ),
              _buildDetail(
                'Saída',
                visit.exitTime != null
                    ? timeFormat.format(visit.exitTime!)
                    : '--:--',
              ),
              _buildDetail(
                'Permanência',
                duration != null ? '${duration.inMinutes} min' : '--',
              ),
              _buildDetail(
                'Sync',
                visit.isSynced ? 'OK' : 'Pendente',
                color: visit.isSynced ? JalapaoTheme.ok : JalapaoTheme.warn,
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildDetail(String label, String value, {Color? color}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label.toUpperCase(),
          style: const TextStyle(
            color: JalapaoTheme.textMuted,
            fontSize: 11,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.6,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          value,
          style: TextStyle(
            color: color ?? JalapaoTheme.textPrimary,
            fontSize: 15,
            fontWeight: FontWeight.w700,
            fontFeatures: JalapaoTheme.tabularFigures,
          ),
        ),
      ],
    );
  }
}

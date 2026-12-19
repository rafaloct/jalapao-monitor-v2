/// Registros do local — a "fila de registros" para corrigir o que foi
/// lançado errado, sem caçar o grupo na tela de operação.
///
/// Um dia por vez (hoje, ontem ou escolhido), todos os estados, com filtro.
/// Ações (sempre auditadas, nada é apagado do servidor):
/// - contador: corrigir pessoas, desfazer saída, cancelar registro;
/// - fervedouro: corrigir pessoas, excluir registro (vira `removido`).
library;

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/ephemeral_group_code.dart';
import '../models/place.dart';
import '../models/place_visit.dart';
import '../models/visit.dart';
import '../providers/place_provider.dart';
import '../providers/visit_provider.dart';
import '../theme/jalapao_theme.dart';
import '../utils/brt.dart';
import '../utils/people_text.dart';
import '../widgets/field_actor.dart';
import '../widgets/manual_adjustment_dialog.dart';

/// Linha neutra da lista, comum aos dois tipos de registro.
class _Row {
  final String id;
  final String code;
  final int pax;
  final String status; // rótulo
  final String bucket; // aberto | saiu | cancelado
  final DateTime arrival;
  final DateTime? entry;
  final DateTime? exit;
  final String? tablet;
  final String? notes;

  const _Row({
    required this.id,
    required this.code,
    required this.pax,
    required this.status,
    required this.bucket,
    required this.arrival,
    this.entry,
    this.exit,
    this.tablet,
    this.notes,
  });
}

class RecordsScreen extends StatefulWidget {
  final Place place;

  const RecordsScreen({super.key, required this.place});

  @override
  State<RecordsScreen> createState() => _RecordsScreenState();
}

class _RecordsScreenState extends State<RecordsScreen> {
  /// `null` = "hoje" (acompanha a virada do dia BRT com a tela aberta).
  DateTime? _pickedDay;

  DateTime get _day => _pickedDay ?? brtToday();

  void _selectDay(DateTime d) => setState(
    () => _pickedDay = civilDayKey(d) == civilDayKey(brtToday()) ? null : d,
  );
  String _filter = 'todos';

  bool get _isFervedouro => widget.place.type == 'fervedouro';

  _Row _fromPlaceVisit(PlaceVisit v) => _Row(
    id: v.id,
    code: EphemeralGroupCode.displayLabel(v.groupName, fallbackId: v.id),
    pax: v.paxQty,
    status: switch (v.status) {
      'visiting' => v.entryTime != null ? 'No atrativo' : 'Chegou',
      'queued' => 'Na fila',
      'exited' => 'Saiu',
      'cancelled' => 'Cancelado',
      _ => v.status,
    },
    bucket: switch (v.status) {
      'exited' => 'saiu',
      'cancelled' => 'cancelado',
      _ => 'aberto',
    },
    arrival: v.arrivalTime,
    entry: v.entryTime,
    exit: v.exitTime,
    tablet: v.tabletId,
    notes: v.notes,
  );

  _Row _fromVisit(Visit v) => _Row(
    id: v.id,
    code: EphemeralGroupCode.displayLabel(
      v.groupName,
      fallbackId: v.groupId.isNotEmpty ? v.groupId : v.id,
    ),
    pax: v.paxQty,
    status: switch (v.status) {
      'fila' => 'Na fila',
      'agua' => 'Na água',
      'concluido' => 'Concluído',
      _ => v.status,
    },
    bucket: v.status == 'concluido' ? 'saiu' : 'aberto',
    arrival: v.arrivalTime,
    entry: v.entryTime,
    exit: v.exitTime,
    tablet: v.tabletId,
  );

  @override
  Widget build(BuildContext context) {
    final pp = context.watch<PlaceProvider>();
    final vp = _isFervedouro ? context.watch<VisitProvider>() : null;
    final all = _isFervedouro
        ? vp!.visitsOnDay(_day).map(_fromVisit).toList()
        : pp
              .placeVisitsOnDay(widget.place.id, _day)
              .map(_fromPlaceVisit)
              .toList();
    final rows = _filter == 'todos'
        ? all
        : all.where((r) => r.bucket == _filter).toList();
    final paxValid = all
        .where((r) => r.bucket != 'cancelado')
        .fold<int>(0, (s, r) => s + r.pax);

    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: Text('Registros · ${widget.place.name}'),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
      ),
      body: Column(
        children: [
          _buildDayBar(context, all.length, paxValid),
          _buildFilterBar(all),
          Expanded(
            child: rows.isEmpty
                ? const Center(
                    child: Text(
                      'Nenhum registro neste filtro.',
                      style: TextStyle(
                        color: JalapaoTheme.textMuted,
                        fontSize: 16,
                      ),
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                    itemCount: rows.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, i) => _buildRow(context, rows[i]),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildDayBar(BuildContext context, int count, int pax) {
    final today = brtToday();
    final yesterday = today.subtract(const Duration(days: 1));
    Widget chip(String label, DateTime d) => Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: civilDayKey(_day) == civilDayKey(d),
        onSelected: (_) => _selectDay(d),
      ),
    );
    final isOther =
        civilDayKey(_day) != civilDayKey(today) &&
        civilDayKey(_day) != civilDayKey(yesterday);
    return Container(
      color: JalapaoTheme.surface,
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
      child: Row(
        children: [
          chip('Hoje', today),
          chip('Ontem', yesterday),
          ActionChip(
            avatar: const Icon(Icons.calendar_month, size: 18),
            label: Text(
              isOther
                  ? '${_day.day.toString().padLeft(2, '0')}/'
                        '${_day.month.toString().padLeft(2, '0')}'
                  : 'Outro dia',
            ),
            onPressed: () async {
              final picked = await showDatePicker(
                context: context,
                initialDate: _day,
                firstDate: today.subtract(const Duration(days: 90)),
                lastDate: today,
              );
              if (picked != null) _selectDay(picked);
            },
          ),
          const Spacer(),
          Text(
            '$count registros · $pax pessoas',
            style: const TextStyle(
              fontWeight: FontWeight.w700,
              color: JalapaoTheme.textPrimary,
              fontFeatures: JalapaoTheme.tabularFigures,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFilterBar(List<_Row> all) {
    int n(String b) => all.where((r) => r.bucket == b).length;
    final opts = <(String, String)>[
      ('todos', 'Todos ${all.length}'),
      ('aberto', 'Abertos ${n('aberto')}'),
      ('saiu', 'Saíram ${n('saiu')}'),
      if (!_isFervedouro) ('cancelado', 'Cancelados ${n('cancelado')}'),
    ];
    return Container(
      alignment: Alignment.centerLeft,
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: Wrap(
        spacing: 8,
        children: [
          for (final (key, label) in opts)
            ChoiceChip(
              label: Text(label),
              selected: _filter == key,
              onSelected: (_) => setState(() => _filter = key),
            ),
        ],
      ),
    );
  }

  Widget _buildRow(BuildContext context, _Row r) {
    final cancelled = r.bucket == 'cancelado';
    String t(DateTime? d) => d == null ? '--:--' : brtHm(d);
    return Material(
      color: cancelled ? JalapaoTheme.surfaceMuted : JalapaoTheme.surface,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: cancelled ? null : () => _openActions(context, r),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              SizedBox(
                width: 52,
                child: Text(
                  '${r.pax}',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    color: cancelled
                        ? JalapaoTheme.textFaint
                        : JalapaoTheme.textPrimary,
                    decoration: cancelled ? TextDecoration.lineThrough : null,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${r.code} · ${r.status}',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: JalapaoTheme.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Chegada ${t(r.arrival)}'
                      '${r.entry != null ? ' · Entrou ${t(r.entry)}' : ''}'
                      '${r.exit != null ? ' · Saiu ${t(r.exit)}' : ''}'
                      '${(r.tablet ?? '').isNotEmpty ? ' · ${r.tablet}' : ''}',
                      style: const TextStyle(color: JalapaoTheme.textMuted),
                    ),
                    if ((r.notes ?? '').isNotEmpty)
                      Text(
                        r.notes!,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: JalapaoTheme.textFaint,
                          fontSize: 14,
                        ),
                      ),
                  ],
                ),
              ),
              if (!cancelled)
                const Icon(Icons.more_vert, color: JalapaoTheme.textFaint),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openActions(BuildContext context, _Row r) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(
                '${r.code} · ${r.pax} pessoa(s)',
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
            ListTile(
              leading: const Icon(Icons.edit),
              title: const Text('Corrigir número de pessoas'),
              onTap: () => Navigator.pop(ctx, 'pax'),
            ),
            if (!_isFervedouro && r.bucket == 'saiu')
              ListTile(
                leading: const Icon(Icons.undo),
                title: const Text('Desfazer saída (voltar para no local)'),
                onTap: () => Navigator.pop(ctx, 'undo'),
              ),
            ListTile(
              leading: const Icon(
                Icons.delete_outline,
                color: JalapaoTheme.danger,
              ),
              title: Text(
                _isFervedouro ? 'Excluir registro' : 'Cancelar registro',
                style: const TextStyle(color: JalapaoTheme.danger),
              ),
              subtitle: const Text(
                'Sai das contagens; o motivo fica registrado',
              ),
              onTap: () => Navigator.pop(ctx, 'delete'),
            ),
          ],
        ),
      ),
    );
    if (action == null || !context.mounted) return;
    switch (action) {
      case 'pax':
        await _editPax(context, r);
      case 'undo':
        await context.read<PlaceProvider>().undoExit(r.id);
        if (context.mounted) _toast(context, '${r.code} voltou para no local.');
      case 'delete':
        await _delete(context, r);
    }
  }

  Future<void> _editPax(BuildContext context, _Row r) async {
    var value = r.pax;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: Text('Pessoas no ${r.code}'),
          content: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              IconButton.filledTonal(
                iconSize: 32,
                onPressed: value > 1 ? () => setD(() => value--) : null,
                icon: const Icon(Icons.remove),
              ),
              SizedBox(
                width: 80,
                child: Text(
                  '$value',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 36,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              IconButton.filledTonal(
                iconSize: 32,
                onPressed: () => setD(() => value++),
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('CANCELAR'),
            ),
            FilledButton(
              onPressed: value == r.pax ? null : () => Navigator.pop(ctx, true),
              child: const Text('SALVAR'),
            ),
          ],
        ),
      ),
    );
    if (ok != true || !context.mounted) return;
    final pp = context.read<PlaceProvider>();
    if (_isFervedouro) {
      final vp = context.read<VisitProvider>();
      final visit = vp.visitsOnDay(_day).where((v) => v.id == r.id).firstOrNull;
      if (visit == null) return;
      final actor = resolveFieldActor(context, vp.tabletId);
      await vp.correctPaxAudited(
        visit,
        value,
        reason: 'Correção na tela Registros: ${r.pax} → $value',
        actorId: actor.actorId,
        actorRole: actor.actorRole,
        placeId: widget.place.id,
      );
    } else {
      await pp.updateVisitDetails(r.id, paxQty: value);
    }
    if (context.mounted) _toast(context, '${r.code}: $value pessoa(s).');
  }

  Future<void> _delete(BuildContext context, _Row r) async {
    final pp = context.read<PlaceProvider>();
    final actor = resolveFieldActor(context, pp.tabletId);
    final result = await showQueueRemovalReasonDialog(
      context: context,
      groupCode: r.code,
      paxQty: r.pax,
      actorId: actor.actorId,
      title: _isFervedouro
          ? 'Excluir ${r.code} (${peopleCount(r.pax)})'
          : 'Cancelar ${r.code} (${peopleCount(r.pax)})',
    );
    if (result == null || !context.mounted) return;
    if (_isFervedouro) {
      final vp = context.read<VisitProvider>();
      final visit = vp.visitsOnDay(_day).where((v) => v.id == r.id).firstOrNull;
      if (visit == null) return;
      await vp.deleteVisitAudited(
        visit,
        reasonCategory: result.reasonCategory,
        reason: result.reason,
        actorId: actor.actorId,
        actorRole: actor.actorRole,
        placeId: widget.place.id,
      );
    } else {
      await pp.cancelVisit(r.id, '${result.reason} (${actor.actorId})');
    }
    if (!context.mounted) return;
    // #322: janela de 30 s para desfazer, com evento compensatório.
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('${r.code} removido das contagens.'),
        duration: const Duration(seconds: 30),
        action: SnackBarAction(
          label: 'DESFAZER',
          onPressed: () async {
            final ok = _isFervedouro
                ? await context.read<VisitProvider>().undoRemovalAudited(
                    actorId: actor.actorId,
                    actorRole: actor.actorRole,
                    placeId: widget.place.id,
                  )
                : await pp.undoCancelVisit(
                    r.id,
                    actorId: actor.actorId,
                    actorRole: actor.actorRole,
                  );
            if (context.mounted) {
              _toast(
                context,
                ok
                    ? '${r.code} restaurado.'
                    : 'Janela de 30 s encerrada; exclusão mantida.',
              );
            }
          },
        ),
      ),
    );
  }

  void _toast(BuildContext context, String msg) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
}

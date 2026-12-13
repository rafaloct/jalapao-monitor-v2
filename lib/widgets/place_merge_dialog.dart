import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/place.dart';
import '../providers/place_provider.dart';
import '../services/auth_service.dart';
import '../services/places/place_merge_service.dart';
import '../theme/jalapao_theme.dart';
import '../utils/brt.dart';

Future<void> showPlaceMergeDialog(
  BuildContext context, {
  required Place source,
}) {
  final places = context
      .read<PlaceProvider>()
      .approvedPlaces
      .where((place) => place.id != source.id && place.type == source.type)
      .toList();

  return showDialog<void>(
    context: context,
    builder: (_) => PlaceMergeDialog(source: source, candidates: places),
  );
}

class PlaceMergeDialog extends StatefulWidget {
  final Place source;
  final List<Place> candidates;

  const PlaceMergeDialog({
    super.key,
    required this.source,
    required this.candidates,
  });

  @override
  State<PlaceMergeDialog> createState() => _PlaceMergeDialogState();
}

class _PlaceMergeDialogState extends State<PlaceMergeDialog> {
  final _reason = TextEditingController();
  Place? _target;
  PlaceMergePreview? _preview;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.candidates.sort((a, b) => b.createdAt.compareTo(a.createdAt));
    if (widget.candidates.isNotEmpty &&
        widget.candidates.first.createdAt.isAfter(widget.source.createdAt)) {
      _target = widget.candidates.first;
    }
  }

  PlaceMergeService _service(BuildContext context) => PlaceMergeService(
    gateway: PbPlaceMergeGateway(context.read<AuthService>().pb),
  );

  Future<void> _loadPreview() async {
    final target = _target;
    if (target == null || _loading) return;
    setState(() {
      _loading = true;
      _error = null;
      _preview = null;
    });
    try {
      final preview = await _service(context)
          .preview(sourcePlaceId: widget.source.id, targetPlaceId: target.id);
      if (!mounted) return;
      setState(() => _preview = preview);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _confirm() async {
    final preview = _preview;
    final provider = context.read<PlaceProvider>();
    final auth = context.read<AuthService>();
    if (preview == null || _loading) return;
    if (provider.pendingOutboxCount > 0) {
      setState(() {
        _error = 'Sincronize os registros pendentes deste tablet antes de consolidar.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await _service(context).execute(
        preview: preview,
        reason: _reason.text,
        actorId: auth.gestorName ?? '',
        actorRole: auth.gestorRole ?? '',
        deviceId: provider.tabletId,
      );
      await provider.markPlaceMerged(
        sourcePlaceId: preview.source.id,
        targetPlaceId: preview.target.id,
      );
      if (!mounted) return;
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            '${preview.source.name} consolidado em ${preview.target.name}.',
          ),
          backgroundColor: JalapaoTheme.ok,
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error =
            'A consolidação não terminou. Confira a rede e revise a trilha de '
            'auditoria antes de tentar novamente.\n$error';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Consolidar cadastro duplicado'),
      content: SizedBox(
        width: 520,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Cadastro de origem: ${widget.source.name} '
                '(${brtDayKey(widget.source.createdAt)})',
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              const Text(
                'O cadastro de origem será arquivado. Nenhum registro é apagado.',
              ),
              const SizedBox(height: 16),
              if (widget.candidates.isEmpty)
                const Text(
                  'Não existe outro cadastro ativo do mesmo tipo para receber '
                  'os registros.',
                  style: TextStyle(color: JalapaoTheme.warn),
                )
              else
                DropdownButtonFormField<Place>(
                  initialValue: _target,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Cadastro que ficará ativo',
                  ),
                  items: [
                    for (final place in widget.candidates)
                      DropdownMenuItem(
                        value: place,
                        child: Text(
                          '${place.name} · ${brtDayKey(place.createdAt)}'
                          '${place == widget.candidates.first ? ' · mais recente' : ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: _loading
                      ? null
                      : (value) => setState(() {
                          _target = value;
                          _preview = null;
                          _error = null;
                        }),
                ),
              if (_target != null) ...[
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: _loading ? null : _loadPreview,
                  icon: const Icon(Icons.preview_outlined),
                  label: const Text('Revisar registros'),
                ),
              ],
              if (_loading) ...[
                const SizedBox(height: 16),
                const Center(child: CircularProgressIndicator()),
              ],
              if (_preview != null) ...[
                const SizedBox(height: 16),
                _PreviewCard(preview: _preview!),
                const SizedBox(height: 16),
                TextField(
                  controller: _reason,
                  maxLines: 3,
                  maxLength: 500,
                  enabled: !_loading,
                  decoration: const InputDecoration(
                    labelText: 'Motivo da consolidação',
                    hintText:
                        'Ex.: cadastro duplicado confirmado com a coordenação',
                  ),
                  onChanged: (_) => setState(() {}),
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _error!,
                  style: const TextStyle(color: JalapaoTheme.danger),
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _loading ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancelar'),
        ),
        FilledButton.icon(
          onPressed:
              _loading ||
                  _preview == null ||
                  _reason.text.trim().length < PlaceMergeService.minReasonLength
              ? null
              : _confirm,
          icon: const Icon(Icons.merge_type),
          label: const Text('Consolidar'),
        ),
      ],
    );
  }
}

class _PreviewCard extends StatelessWidget {
  final PlaceMergePreview preview;

  const _PreviewCard({required this.preview});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: JalapaoTheme.surfaceMuted,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: JalapaoTheme.outline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${preview.source.name} → ${preview.target.name}',
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          Text(
            '${preview.source.id} → ${preview.target.id}',
            style: const TextStyle(fontSize: 12, color: JalapaoTheme.textMuted),
          ),
          const SizedBox(height: 10),
          Text('${preview.placeVisitIds.length} registro(s) em place_visits'),
          Text(
            '${preview.legacyVisitIds.length} registro(s) legados em visits',
          ),
          const SizedBox(height: 10),
          Text(
            preview.totalRecords == 0
                ? 'Não há visitas para mover; somente o cadastro de origem será arquivado.'
                : 'Total: ${preview.totalRecords} referência(s) de visita serão preservadas.',
            style: const TextStyle(color: JalapaoTheme.textMuted),
          ),
        ],
      ),
    );
  }
}

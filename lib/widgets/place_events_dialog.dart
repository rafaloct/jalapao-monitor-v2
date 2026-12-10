/// Gestão da programação do atrativo (EVT-1) — diálogo do gestor: lista os
/// eventos ativos, cria ("Churrasco", "Luau na praia", trilha guiada, aviso)
/// e desativa. A tag aparece no painel operacional no dia — em baixa
/// temporada o visitante sabe o que existe sem perguntar.
///
/// Escrita exige rede (operação do gestor); o painel lê offline do cache.
library;

import 'package:material_ui/material_ui.dart';
import 'package:pocketbase/pocketbase.dart';

import '../config/app_config.dart';
import '../models/place_event.dart';
import '../services/events/place_events_service.dart';
import '../theme/jalapao_theme.dart';

class PlaceEventsDialog extends StatefulWidget {
  final String placeId;
  final String placeName;

  const PlaceEventsDialog({
    super.key,
    required this.placeId,
    required this.placeName,
  });

  static Future<void> open(
    BuildContext context, {
    required String placeId,
    required String placeName,
  }) {
    return showDialog(
      context: context,
      builder: (_) => PlaceEventsDialog(placeId: placeId, placeName: placeName),
    );
  }

  @override
  State<PlaceEventsDialog> createState() => _PlaceEventsDialogState();
}

class _PlaceEventsDialogState extends State<PlaceEventsDialog> {
  final _titleCtrl = TextEditingController();
  final _timeCtrl = TextEditingController();
  String _kind = 'refeicao';
  List<PlaceEvent> _events = const [];
  bool _loading = true;
  bool _saving = false;
  String? _error;
  PlaceEventsService? _svc;

  static const _kinds = {
    'refeicao': 'Refeição',
    'evento': 'Evento',
    'trilha': 'Trilha',
    'aviso': 'Aviso',
  };

  @override
  void initState() {
    super.initState();
    _boot();
  }

  Future<void> _boot() async {
    final svc = await PlaceEventsService.open(pb: PocketBase(AppConfig.pbUrl));
    _svc = svc;
    await _reload();
  }

  Future<void> _reload() async {
    final svc = _svc;
    if (svc == null) return;
    try {
      final result = await svc.loadEvents(widget.placeId);
      if (!mounted) return;
      setState(() {
        _events = result.events;
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Sem conexao — edicao indisponivel.';
      });
    }
  }

  Future<void> _create() async {
    final title = _titleCtrl.text.trim();
    if (title.isEmpty || _saving) return;
    final svc = _svc;
    if (svc == null) return;
    setState(() => _saving = true);
    try {
      await svc.createEvent(
        placeId: widget.placeId,
        title: title,
        kind: _kind,
        timeLabel: _timeCtrl.text.trim(),
      );
      _titleCtrl.clear();
      _timeCtrl.clear();
      await _reload();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Falha ao salvar — verifique a conexao.'),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _deactivate(PlaceEvent e) async {
    final svc = _svc;
    if (svc == null) return;
    try {
      await svc.deactivate(widget.placeId, e.eventId);
      await _reload();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Falha ao remover — verifique a conexao.'),
          ),
        );
      }
    }
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _timeCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Programação — ${widget.placeName}'),
      content: SizedBox(
        width: 460,
        child: _loading
            ? const SizedBox(
                height: 80,
                child: Center(child: CircularProgressIndicator()),
              )
            : SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (_error != null)
                      Text(
                        _error!,
                        style: const TextStyle(color: JalapaoTheme.textMuted),
                      ),
                    if (_events.isEmpty && _error == null)
                      const Text(
                        'Nenhum evento ativo. Cadastre o primeiro — '
                        'a tag aparece no painel operacional no dia.',
                        style: TextStyle(color: JalapaoTheme.textMuted),
                      ),
                    for (final e in _events)
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          '${e.title}${e.timeLabel.isEmpty ? '' : ' · ${e.timeLabel}'}',
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        subtitle: Text(
                          '${_kinds[e.kind] ?? e.kind} · ${e.eventDate}${e.isToday ? ' · HOJE' : ''}',
                        ),
                        trailing: IconButton(
                          icon: const Icon(Icons.delete_outline, size: 20),
                          tooltip: 'Remover',
                          onPressed: () => _deactivate(e),
                        ),
                      ),
                    const Divider(height: 20),
                    const Text(
                      'NOVO — hoje por padrão',
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 12,
                        letterSpacing: 1.1,
                        color: JalapaoTheme.primaryDeep,
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _titleCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Título (ex.: Churrasco, Luau na praia)',
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      children: [
                        for (final k in _kinds.entries)
                          ChoiceChip(
                            label: Text(k.value),
                            selected: _kind == k.key,
                            onSelected: (_) => setState(() => _kind = k.key),
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _timeCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Horário (opcional — ex.: 12h–14h)',
                      ),
                    ),
                  ],
                ),
              ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('FECHAR'),
        ),
        ElevatedButton.icon(
          onPressed: _saving || _error != null ? null : _create,
          icon: const Icon(Icons.add, size: 18),
          label: Text(_saving ? 'SALVANDO…' : 'ADICIONAR'),
          style: ElevatedButton.styleFrom(
            backgroundColor: JalapaoTheme.primaryDeep,
            foregroundColor: JalapaoTheme.onPrimary,
          ),
        ),
      ],
    );
  }
}

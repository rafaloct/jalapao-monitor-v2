/// Tags de programação do dia (EVT-1) — faixa glanceable no painel
/// operacional: "HOJE: 🍖 Churrasco 12h · 🎵 Luau 20h". Autossuficiente:
/// carrega do serviço (online→PB, offline→cache) e se oculta quando não há
/// nada no dia — zero ruído visual em dia sem programação.
library;

import 'package:material_ui/material_ui.dart';
import 'package:pocketbase/pocketbase.dart';
import 'package:provider/provider.dart';

import '../config/app_config.dart';
import '../models/place_event.dart';
import '../providers/place_provider.dart';
import '../services/events/place_events_service.dart';
import '../theme/jalapao_theme.dart';
import 'place_offers_dialog.dart';

class TodayEventsBanner extends StatefulWidget {
  final String placeId;

  const TodayEventsBanner({super.key, required this.placeId});

  @override
  State<TodayEventsBanner> createState() => _TodayEventsBannerState();
}

class _TodayEventsBannerState extends State<TodayEventsBanner> {
  List<PlaceEvent> _events = const [];
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// Troca de atrativo na mesma tela (seletor do header): o State sobrevive
  /// porque o widget ocupa a mesma posição na árvore — sem recarregar, a
  /// faixa exibiria os eventos do place ANTERIOR (defeito visto no tablet:
  /// "Almoço caseiro" da pousada dentro do restaurante).
  @override
  void didUpdateWidget(TodayEventsBanner oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.placeId != widget.placeId) {
      setState(() {
        _events = const [];
        _loaded = false;
      });
      _load();
    }
  }

  Future<void> _load() async {
    try {
      final svc = await PlaceEventsService.open(
        pb: PocketBase(AppConfig.pbUrl),
      );
      final result = await svc.loadToday(widget.placeId);
      if (!mounted) return;
      setState(() {
        _events = result.events;
        _loaded = true;
      });
    } catch (_) {
      if (mounted) setState(() => _loaded = true);
    }
  }

  static const _icons = {
    'refeicao': Icons.restaurant,
    'evento': Icons.celebration,
    'trilha': Icons.hiking,
    'aviso': Icons.campaign,
  };

  @override
  Widget build(BuildContext context) {
    if (!_loaded) return const SizedBox.shrink();
    final provider = context.watch<PlaceProvider>();
    final place = provider.getPlace(widget.placeId);
    if (place == null) return const SizedBox.shrink();
    final offerCount = provider.dailyOffersForPlace(widget.placeId).length;
    return Container(
      width: double.infinity,
      color: JalapaoTheme.surface,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      child: Wrap(
        spacing: 8,
        runSpacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          if (_events.isNotEmpty)
            const Text(
              'HOJE:',
              style: TextStyle(
                fontWeight: FontWeight.w800,
                fontSize: 12,
                letterSpacing: 1.1,
                color: JalapaoTheme.secondaryDeep,
              ),
            ),
          for (final e in _events)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: JalapaoTheme.background,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: JalapaoTheme.secondaryDeep),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    _icons[e.kind] ?? Icons.campaign,
                    size: 14,
                    color: JalapaoTheme.secondaryDeep,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    e.title + (e.timeLabel.isEmpty ? '' : ' · ${e.timeLabel}'),
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: JalapaoTheme.textPrimary,
                    ),
                  ),
                ],
              ),
            ),
          ActionChip(
            avatar: const Icon(Icons.campaign, size: 16),
            label: Text(
              offerCount == 0 ? 'Avisar hoje' : 'Avisos do dia ($offerCount)',
            ),
            onPressed: () => showPlaceOffersDialog(context, place),
          ),
        ],
      ),
    );
  }
}

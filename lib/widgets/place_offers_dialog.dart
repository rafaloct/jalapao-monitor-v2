import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/place.dart';
import '../models/place_offer.dart';
import '../providers/place_provider.dart';
import '../theme/jalapao_theme.dart';
import '../utils/brt.dart';

Future<void> showPlaceOffersDialog(BuildContext context, Place place) {
  return showDialog<void>(
    context: context,
    builder: (_) => PlaceOffersDialog(place: place),
  );
}

class PlaceOffersDialog extends StatefulWidget {
  final Place place;

  const PlaceOffersDialog({super.key, required this.place});

  @override
  State<PlaceOffersDialog> createState() => _PlaceOffersDialogState();
}

class _PlaceOffersDialogState extends State<PlaceOffersDialog> {
  final _price = TextEditingController();
  final _meetingPoint = TextEditingController();
  final _maxPax = TextEditingController();
  PlaceOfferTemplate? _selected;
  TimeOfDay? _validTo;
  bool _saving = false;
  String? _error;

  void _select(PlaceOfferTemplate template) {
    setState(() {
      _selected = template;
      _validTo = TimeOfDay(
        hour: template.defaultEndHour,
        minute: template.defaultEndMinute,
      );
      _error = null;
    });
  }

  Future<void> _chooseTime() async {
    final result = await showTimePicker(
      context: context,
      initialTime: _validTo ?? const TimeOfDay(hour: 18, minute: 0),
    );
    if (result != null) setState(() => _validTo = result);
  }

  Future<void> _publish() async {
    final template = _selected;
    final time = _validTo;
    if (template == null || time == null || _saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final maxPax = _maxPax.text.trim().isEmpty
          ? null
          : int.tryParse(_maxPax.text);
      if (_maxPax.text.trim().isNotEmpty && maxPax == null) {
        throw const FormatException('Informe uma quantidade válida de vagas.');
      }
      if (maxPax != null && maxPax < 1) {
        throw const FormatException('Informe pelo menos uma vaga.');
      }
      final validTo = brtDayStart(brtToday())
          .add(Duration(hours: time.hour, minutes: time.minute));
      await context.read<PlaceProvider>().publishDailyOffer(
        placeId: widget.place.id,
        template: template,
        validTo: validTo,
        priceText: _price.text,
        meetingPoint: _meetingPoint.text,
        maxPax: maxPax,
      );
      if (!mounted) return;
      setState(() {
        _selected = null;
        _price.clear();
        _meetingPoint.clear();
        _maxPax.clear();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Aviso do dia salvo para envio.')),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  void dispose() {
    _price.dispose();
    _meetingPoint.dispose();
    _maxPax.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final offers = context.watch<PlaceProvider>().dailyOffersForPlace(
      widget.place.id,
    );
    return AlertDialog(
      title: Text('Avisos de hoje — ${widget.place.name}'),
      content: SizedBox(
        width: 560,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (offers.isNotEmpty) ...[
                const Text(
                  'Avisos ativos',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                for (final offer in offers)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(offer.title),
                    subtitle: Text(
                      [
                        if (offer.priceText != null) offer.priceText,
                        'até ${brtHm(offer.validTo)}',
                        if (!offer.isSynced) 'aguardando envio',
                      ].join(' · '),
                    ),
                    trailing: TextButton(
                      onPressed: _saving
                          ? null
                          : () => context
                                .read<PlaceProvider>()
                                .revokeDailyOffer(offer),
                      child: const Text('Encerrar'),
                    ),
                  ),
                const Divider(height: 24),
              ],
              const Text(
                'Escolha um aviso',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final template in PlaceOfferTemplates.all)
                    ChoiceChip(
                      label: Text(template.title),
                      selected: _selected?.ref == template.ref,
                      onSelected: _saving ? null : (_) => _select(template),
                    ),
                ],
              ),
              if (_selected != null) ...[
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _saving ? null : _chooseTime,
                        icon: const Icon(Icons.schedule),
                        label: Text(
                          'Válido até ${_validTo?.format(context) ?? '--:--'}',
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _price,
                  maxLength: 40,
                  decoration: const InputDecoration(
                    labelText: 'Preço (opcional)',
                    hintText: 'Ex.: R\$ 40 por pessoa',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _meetingPoint,
                  maxLength: 80,
                  decoration: const InputDecoration(
                    labelText: 'Ponto de encontro (opcional)',
                    hintText: 'Ex.: portaria da pousada',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _maxPax,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Vagas informativas (opcional)',
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'A oferta usa texto padrão. Para texto livre, a coordenação '
                  'faz a revisão antes da publicação.',
                  style: TextStyle(color: JalapaoTheme.textMuted),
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
          onPressed: _saving ? null : () => Navigator.of(context).pop(),
          child: const Text('Fechar'),
        ),
        FilledButton.icon(
          onPressed: _selected == null || _validTo == null || _saving
              ? null
              : _publish,
          icon: const Icon(Icons.campaign),
          label: const Text('Publicar aviso'),
        ),
      ],
    );
  }
}

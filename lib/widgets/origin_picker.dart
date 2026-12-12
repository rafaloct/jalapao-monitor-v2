/// Seletor de origem do turista — lista oficial (IBGE / países), nunca
/// texto livre, com suporte a GRUPO MISTO (pacote dividido por gente de
/// lugares diferentes): cada origem leva quantas pessoas vieram de lá.
///
/// Fluxo de 1 toque no caso comum: atalho frequente → todas as pessoas.
/// Grupo misto: toca outra origem e ajusta as quantidades com −/+.
/// O que sobrar sem origem é salvo como "Não informado", explícito.
library;

import 'package:material_ui/material_ui.dart';

import '../models/tourist_origin.dart';
import '../services/geo/gazetteer.dart';
import '../theme/jalapao_theme.dart';

/// Abre o seletor. Devolve as parcelas normalizadas (somam [totalPax]) ou
/// null se o operador cancelar.
Future<List<OriginShare>?> showOriginPicker(
  BuildContext context, {
  required int totalPax,
  List<OriginShare> initial = const [],
  List<OriginShare> suggestions = const [],
}) {
  return Navigator.of(context).push<List<OriginShare>>(
    MaterialPageRoute(
      fullscreenDialog: true,
      builder: (_) => OriginPickerPage(
        totalPax: totalPax,
        initial: initial,
        suggestions: suggestions,
      ),
    ),
  );
}

class OriginPickerPage extends StatefulWidget {
  final int totalPax;
  final List<OriginShare> initial;
  final List<OriginShare> suggestions;

  const OriginPickerPage({
    super.key,
    required this.totalPax,
    this.initial = const [],
    this.suggestions = const [],
  });

  @override
  State<OriginPickerPage> createState() => _OriginPickerPageState();
}

class _OriginPickerPageState extends State<OriginPickerPage> {
  late final List<OriginShare> _shares = [
    for (final s in widget.initial)
      if (s.kind != OriginKind.naoInformado) s,
  ];
  Gazetteer? _gaz;
  bool _abroad = false;
  String? _uf;
  String _query = '';
  final _search = TextEditingController();

  int get _assigned => _shares.fold(0, (a, s) => a + s.pax);
  int get _left => widget.totalPax - _assigned;

  @override
  void initState() {
    super.initState();
    Gazetteer.load().then((g) {
      if (mounted) setState(() => _gaz = g);
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _add(OriginShare o) {
    setState(() {
      final i = _shares.indexWhere((s) => s.key == o.key);
      if (i >= 0) {
        if (_left > 0) _shares[i] = _shares[i].withPax(_shares[i].pax + 1);
      } else {
        // Primeira origem leva todo mundo; as seguintes, 1 (ajustável) —
        // tirada de quem tem mais, para caber no total.
        if (_left > 0) {
          _shares.add(o.withPax(_shares.isEmpty ? _left : 1));
        } else {
          final big = _shares.indexed
              .where((e) => e.$2.pax > 1)
              .fold<(int, OriginShare)?>(
                null,
                (b, e) => b == null || e.$2.pax > b.$2.pax ? e : b,
              );
          if (big == null) return; // todos com 1: total não comporta outra
          _shares[big.$1] = big.$2.withPax(big.$2.pax - 1);
          _shares.add(o.withPax(1));
        }
      }
      _query = '';
      _search.clear();
    });
  }

  /// Índice da maior parcela (exceto [except]) que pode ceder 1 pessoa.
  int? _donor(int except) {
    int? best;
    for (var j = 0; j < _shares.length; j++) {
      if (j == except || _shares[j].pax < 2) continue;
      if (best == null || _shares[j].pax > _shares[best].pax) best = j;
    }
    return best;
  }

  bool _canGrow(int i) => _left > 0 || _donor(i) != null;

  void _setPax(int i, int pax) {
    setState(() {
      if (pax < 1) {
        _shares.removeAt(i);
      } else if (pax <= _shares[i].pax || _left > 0) {
        _shares[i] = _shares[i].withPax(pax);
      } else if (_donor(i) case final d?) {
        // Total cheio: + numa origem tira 1 da maior das outras.
        _shares[d] = _shares[d].withPax(_shares[d].pax - 1);
        _shares[i] = _shares[i].withPax(pax);
      }
    });
  }

  void _save() =>
      Navigator.of(context)
          .pop(TouristOrigins.normalize(_shares, widget.totalPax));

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
        title: Text(
          'De onde vem o grupo? · ${widget.totalPax} '
          'pessoa${widget.totalPax > 1 ? 's' : ''}',
        ),
        actions: [
          TextButton(
            onPressed: () =>
                Navigator.of(context)
                    .pop([OriginShare.naoInformado(widget.totalPax)]),
            style: TextButton.styleFrom(
              foregroundColor: JalapaoTheme.onPrimary,
            ),
            child: const Text('NÃO INFORMADO'),
          ),
          const SizedBox(width: 8),
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: FilledButton(
              onPressed: _save,
              style: FilledButton.styleFrom(
                backgroundColor: JalapaoTheme.onPrimary,
                foregroundColor: JalapaoTheme.primaryDeep,
              ),
              child: const Text('SALVAR'),
            ),
          ),
        ],
      ),
      body: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(flex: 5, child: _buildCatalog()),
          const VerticalDivider(width: 1),
          SizedBox(width: 360, child: _buildShares()),
        ],
      ),
    );
  }

  Widget _buildShares() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'ORIGENS DO GRUPO',
          style: TextStyle(
            fontWeight: FontWeight.w800,
            letterSpacing: 1.2,
            color: JalapaoTheme.textMuted,
          ),
        ),
        const SizedBox(height: 4),
        const Text(
          'Grupo misto? Toque em mais de uma origem e ajuste as pessoas.',
          style: TextStyle(color: JalapaoTheme.textFaint, fontSize: 13),
        ),
        const SizedBox(height: 12),
        for (var i = 0; i < _shares.length; i++)
          Card(
            color: JalapaoTheme.surface,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _shares[i].label,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 15,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Menos uma pessoa',
                    onPressed: () => _setPax(i, _shares[i].pax - 1),
                    icon: Icon(
                      _shares[i].pax == 1 ? Icons.close : Icons.remove,
                    ),
                  ),
                  SizedBox(
                    width: 32,
                    child: Text(
                      '${_shares[i].pax}',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Mais uma pessoa',
                    onPressed: _canGrow(i)
                        ? () => _setPax(i, _shares[i].pax + 1)
                        : null,
                    icon: const Icon(Icons.add),
                  ),
                ],
              ),
            ),
          ),
        if (_left > 0)
          Card(
            color: JalapaoTheme.surfaceMuted,
            child: ListTile(
              title: const Text(OriginShare.naoInformadoLabel),
              subtitle: const Text('ninguém informou'),
              trailing: Text(
                '$_left',
                style: const TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                  color: JalapaoTheme.textMuted,
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildCatalog() {
    final g = _gaz;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.suggestions.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final s in widget.suggestions)
                  ActionChip(
                    avatar: const Icon(Icons.history, size: 18),
                    label: Text(s.label),
                    onPressed: () => _add(s),
                  ),
              ],
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Row(
            children: [
              SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(value: false, label: Text('Brasil')),
                  ButtonSegment(value: true, label: Text('Exterior')),
                ],
                selected: {_abroad},
                onSelectionChanged: (v) => setState(() {
                  _abroad = v.first;
                  _uf = null;
                }),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextField(
                  controller: _search,
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    hintText: _abroad
                        ? 'Buscar país'
                        : 'Buscar município (ex.: Palmas)',
                    isDense: true,
                  ),
                  onChanged: (v) => setState(() => _query = v),
                ),
              ),
            ],
          ),
        ),
        if (!_abroad)
          SizedBox(
            height: 48,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              children: [
                for (final u in ufs)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(u.sigla),
                      selected: _uf == u.sigla,
                      onSelected: (on) =>
                          setState(() => _uf = on ? u.sigla : null),
                    ),
                  ),
              ],
            ),
          ),
        const Divider(height: 1),
        Expanded(
          child: g == null
              ? const Center(child: CircularProgressIndicator())
              : _buildResults(g),
        ),
      ],
    );
  }

  Widget _buildResults(Gazetteer g) {
    final results = _abroad
        ? g.searchPaises(_query)
        : g.searchMunicipios(_query, uf: _uf);
    final uf = _uf == null ? null : ufs.firstWhere((u) => u.sigla == _uf);
    return ListView(
      children: [
        if (uf != null)
          ListTile(
            leading: const Icon(Icons.map_outlined),
            title: Text('Só o estado: ${uf.nome}'),
            subtitle: const Text('quando o turista não sabe dizer a cidade'),
            onTap: () => _add(Gazetteer.ufOrigin(uf)),
          ),
        for (final o in results)
          ListTile(
            title: Text(o.label),
            trailing: const Icon(Icons.add_circle_outline),
            onTap: () => _add(o),
          ),
        if (results.isEmpty)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              'Nada encontrado. Tente outro nome, escolha só o estado ou '
              'use NÃO INFORMADO.',
              textAlign: TextAlign.center,
              style: TextStyle(color: JalapaoTheme.textMuted),
            ),
          ),
      ],
    );
  }
}

/// Campo de formulário: mostra o resumo e abre o seletor. Guarda o estado
/// em [value] (parcelas) e avisa por [onChanged].
class OriginField extends StatelessWidget {
  final int totalPax;
  final List<OriginShare> value;
  final List<OriginShare> suggestions;
  final ValueChanged<List<OriginShare>> onChanged;

  const OriginField({
    super.key,
    required this.totalPax,
    required this.value,
    required this.onChanged,
    this.suggestions = const [],
  });

  @override
  Widget build(BuildContext context) {
    final summary = TouristOrigins.summary(value);
    final notInformed =
        value.isNotEmpty &&
        value.every((s) => s.kind == OriginKind.naoInformado);
    return InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: () async {
        final r = await showOriginPicker(
          context,
          totalPax: totalPax,
          initial: value,
          suggestions: suggestions,
        );
        if (r != null) onChanged(r);
      },
      child: InputDecorator(
        decoration: const InputDecoration(
          labelText: 'Origem do grupo',
          prefixIcon: Icon(Icons.place_outlined),
          suffixIcon: Icon(Icons.chevron_right),
        ),
        child: Text(
          summary ??
              (notInformed
                  ? OriginShare.naoInformadoLabel
                  : 'Toque para escolher (cidade, estado ou país)'),
          style: TextStyle(
            color: summary == null
                ? JalapaoTheme.textMuted
                : JalapaoTheme.textPrimary,
          ),
        ),
      ),
    );
  }
}

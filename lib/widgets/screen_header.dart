import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../models/place.dart';
import '../theme/jalapao_theme.dart';
import 'place_icon.dart';

/// Cabeçalho operacional (64dp) compartilhado pelas telas de campo.
///
/// Em tablet landscape o topo concentra identidade do local, estado de ocupação
/// glanceable (Bollenbach 2024 / Putjorn 2025) e ações agrupadas com alvo ≥ 48dp.
class ScreenHeader extends StatelessWidget implements PreferredSizeWidget {
  const ScreenHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.leading,
    this.actions = const [],
    this.pinnedActions = const [],
    this.center,
  });

  static const double height = 68;

  final Widget title;
  final Widget? subtitle;
  final Widget? leading;
  final Widget? center;

  /// Ações secundárias: podem rolar horizontalmente em telas estreitas,
  /// sempre com indicador visual quando há conteúdo oculto.
  final List<Widget> actions;

  /// Ações críticas do operador (Gestor, Sync): fora da área rolável,
  /// sempre visíveis — nunca parecem "sumidas" atrás da rolagem.
  final List<Widget> pinnedActions;

  @override
  Size get preferredSize => const Size.fromHeight(height);

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: const BoxDecoration(
        color: JalapaoTheme.surface,
        border: Border(
          bottom: BorderSide(color: JalapaoTheme.outline, width: 1.5),
        ),
      ),
      child: Row(
        children: [
          if (leading != null) leading!,
          Expanded(
            flex: 2,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                DefaultTextStyle(
                  style: const TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: JalapaoTheme.textPrimary,
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.3,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  child: title,
                ),
                if (subtitle != null) ...[
                  const SizedBox(height: 2),
                  DefaultTextStyle(
                    style: const TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: JalapaoTheme.textMuted,
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      letterSpacing: 0.4,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    child: subtitle!,
                  ),
                ],
              ],
            ),
          ),
          if (center != null) ...[const SizedBox(width: 12), center!],
          if (actions.isNotEmpty || pinnedActions.isNotEmpty) ...[
            const SizedBox(width: 8),
            Flexible(
              flex: 5,
              child: HeaderActionsBar(
                scrollableActions: actions,
                pinnedActions: pinnedActions,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Barra de ações do cabeçalho: secundárias roláveis + críticas fixas.
///
/// Correção de campo (2026-12-18): com o botão Contas (folio) a fila
/// rolável empurrou Gestor/Sync para fora da tela sem nenhum sinal de
/// rolagem, e o operador concluiu que os botões tinham sumido. Agora:
/// - [pinnedActions] (Gestor, Sync) ficam fora da rolagem, sempre visíveis;
/// - quando as secundárias transbordam, um indicador (fade + chevron,
///   com rótulo semântico) mostra que há mais ações ao arrastar.
///
/// Tribunal das telas (#374, tablet B em retrato): em largura estreita os
/// itens fixos espremiam a área rolável até ela sumir — Contas/Caixa/
/// Hist./Menu/Bilhete inalcançáveis, sem chevron. Correção: abaixo de
/// [HeaderActionsBar.narrowBreakpoint] tudo entra numa única rolagem
/// horizontal (fixas primeiro, visíveis ao repouso) com chevron tocável
/// que rola a barra; nada some sem indicação em retrato ou paisagem.
class HeaderActionsBar extends StatefulWidget {
  const HeaderActionsBar({
    super.key,
    this.scrollableActions = const [],
    this.pinnedActions = const [],
  });

  final List<Widget> scrollableActions;
  final List<Widget> pinnedActions;

  static const Key scrollHintKey = Key('header_actions_scroll_hint');
  static const Key scrollHintLeftKey = Key('header_actions_scroll_hint_left');

  /// Abaixo desta largura disponível, fixas + roláveis dividem uma única
  /// rolagem: reservar as fixas fora espremeria as demais até sumirem.
  static const double narrowBreakpoint = 480;

  @override
  State<HeaderActionsBar> createState() => _HeaderActionsBarState();
}

class _HeaderActionsBarState extends State<HeaderActionsBar> {
  final ScrollController _controller = ScrollController();
  bool _canScrollRight = false;
  bool _canScrollLeft = false;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_updateHints);
    WidgetsBinding.instance.addPostFrameCallback((_) => _updateHints());
  }

  @override
  void didUpdateWidget(HeaderActionsBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    WidgetsBinding.instance.addPostFrameCallback((_) => _updateHints());
  }

  @override
  void dispose() {
    _controller.removeListener(_updateHints);
    _controller.dispose();
    super.dispose();
  }

  void _updateHints() {
    if (!mounted || !_controller.hasClients) return;
    final position = _controller.position;
    final right =
        position.maxScrollExtent > 1 &&
        position.pixels < position.maxScrollExtent - 1;
    final left = position.pixels > 1;
    if (right != _canScrollRight || left != _canScrollLeft) {
      setState(() {
        _canScrollRight = right;
        _canScrollLeft = left;
      });
    }
  }

  void _scrollByPage({required bool right}) {
    if (!_controller.hasClients) return;
    final position = _controller.position;
    final page = position.viewportDimension * 0.8;
    final target = (position.pixels + (right ? page : -page)).clamp(
      0.0,
      position.maxScrollExtent,
    );
    _controller.animateTo(
      target,
      duration: const Duration(milliseconds: 250),
      curve: Curves.easeOut,
    );
  }

  /// Chevron tocável (não só decorativo): rola a barra e expõe a ação
  /// para leitores de tela — em retrato é o caminho visível até as ações
  /// que não cabem.
  Widget _hint({required bool right}) {
    return Semantics(
      button: true,
      label: right
          ? 'Mais ações: tocar para ver as próximas'
          : 'Ações anteriores: tocar para voltar',
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          key: right
              ? HeaderActionsBar.scrollHintKey
              : HeaderActionsBar.scrollHintLeftKey,
          onTap: () => _scrollByPage(right: right),
          child: Container(
            width: 36,
            constraints: const BoxConstraints(
              minHeight: JalapaoTheme.minTouch,
            ),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: right ? Alignment.centerLeft : Alignment.centerRight,
                end: right ? Alignment.centerRight : Alignment.centerLeft,
                colors: [
                  JalapaoTheme.surface.withValues(alpha: 0),
                  JalapaoTheme.surface,
                ],
              ),
            ),
            child: Icon(
              right ? Icons.chevron_right : Icons.chevron_left,
              color: JalapaoTheme.primaryDeep,
              size: 28,
            ),
          ),
        ),
      ),
    );
  }

  Widget _scrollArea(List<Widget> children) {
    return NotificationListener<ScrollMetricsNotification>(
      // Rotação/resize muda o transbordo sem rebuild do pai: sem isto o
      // chevron podia ficar ausente justamente ao virar para retrato.
      onNotification: (_) {
        WidgetsBinding.instance.addPostFrameCallback((_) => _updateHints());
        return false;
      },
      child: Stack(
        children: [
          Align(
            alignment: Alignment.centerRight,
            child: SingleChildScrollView(
              controller: _controller,
              scrollDirection: Axis.horizontal,
              child: Row(mainAxisSize: MainAxisSize.min, children: children),
            ),
          ),
          if (_canScrollLeft)
            Positioned(left: 0, top: 0, bottom: 0, child: _hint(right: false)),
          if (_canScrollRight)
            Positioned(right: 0, top: 0, bottom: 0, child: _hint(right: true)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final narrow =
            constraints.maxWidth.isFinite &&
            constraints.maxWidth < HeaderActionsBar.narrowBreakpoint;
        if (narrow) {
          // Retrato/estreito: uma rolagem só, fixas (Gestor/Sync) primeiro
          // e visíveis ao repouso; o chevron leva às demais. Nenhuma ação
          // fica fora da tela sem indicação nem fora do alcance do dedo.
          return _scrollArea([
            ...widget.pinnedActions,
            if (widget.pinnedActions.isNotEmpty &&
                widget.scrollableActions.isNotEmpty)
              const SizedBox(width: 6),
            ...widget.scrollableActions,
          ]);
        }
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (widget.scrollableActions.isNotEmpty)
              Flexible(child: _scrollArea(widget.scrollableActions)),
            if (widget.pinnedActions.isNotEmpty) ...[
              const SizedBox(width: 6),
              ...widget.pinnedActions,
            ],
          ],
        );
      },
    );
  }
}

/// Medidor glanceable de ocupação vs. capacidade física (Bollenbach 2024 + Putjorn 2025).
///
/// Combina ícone semântico + contagem tabular + barra + rótulo de regra
/// (`LIVRE` / `ATENÇÃO` / `LOTADO`) — legível sob sol direto sem depender só de cor.
class OccupancyGaugePill extends StatelessWidget {
  const OccupancyGaugePill({
    super.key,
    required this.occupancy,
    required this.capacity,
    this.unitLabel,
    this.onLongPress,
    this.hint,
  });

  final int occupancy;
  final int capacity;
  final String? unitLabel;
  final VoidCallback? onLongPress;
  final String? hint;

  @override
  Widget build(BuildContext context) {
    final color = JalapaoTheme.occupancyColor(occupancy, capacity);
    final statusLabel = JalapaoTheme.occupancyStatusLabel(occupancy, capacity);
    final icon = JalapaoTheme.occupancyIcon(occupancy, capacity);
    final ratio = capacity > 0 ? (occupancy / capacity).clamp(0.0, 1.0) : 0.0;
    final pct = capacity > 0 ? ((occupancy / capacity) * 100).round() : 0;
    final countText = capacity > 0 ? '$occupancy / $capacity' : '$occupancy';

    // Sem LayoutBuilder: dialogs do material_ui usam IntrinsicWidth para se
    // dimensionar, e LayoutBuilder NAO suporta computacao intrinseca — qualquer
    // pill dentro de dialogo/exibicao intrinseca derrubava o render tree
    // inteiro (crash e2e tangorpro, "LayoutBuilder does not support returning
    // intrinsic dimensions"). MediaQuery da largura da TELA e uma aproximacao
    // estavel e imune a contexto intrinseco.
    final screenWidth = MediaQuery.sizeOf(context).width;
    final content = Builder(
      builder: (context) {
        final compact = screenWidth < 900;
        final horizontalPadding = compact ? 8.0 : 10.0;
        final progressWidth = compact ? 56.0 : 68.0;
        final statusText = compact ? statusLabel : '$statusLabel · $pct%';

        final countRow = Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              countText,
              style: TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: color,
                fontSize: compact ? 16 : 18,
                fontWeight: FontWeight.w700,
                fontFeatures: JalapaoTheme.tabularFigures,
              ),
            ),
            if (unitLabel != null && unitLabel!.isNotEmpty) ...[
              const SizedBox(width: 4),
              Text(
                unitLabel!,
                style: const TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.textMuted,
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
            if (!compact && capacity > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: color,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  statusText,
                  maxLines: 1,
                  softWrap: false,
                  style: const TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: JalapaoTheme.onPrimary,
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.3,
                    fontFeatures: JalapaoTheme.tabularFigures,
                  ),
                ),
              ),
            ],
          ],
        );

        return Container(
          constraints: const BoxConstraints(minHeight: JalapaoTheme.minTouch),
          padding: EdgeInsets.symmetric(
            horizontal: horizontalPadding,
            vertical: 6,
          ),
          decoration: BoxDecoration(
            color: JalapaoTheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: color, width: 2),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, color: color, size: compact ? 18 : 22),
              SizedBox(width: compact ? 6 : 8),
              Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  countRow,
                  if (capacity > 0) ...[
                    const SizedBox(height: 4),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: progressWidth,
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(3),
                            child: LinearProgressIndicator(
                              value: ratio,
                              minHeight: 5,
                              backgroundColor: JalapaoTheme.surfaceMuted,
                              valueColor: AlwaysStoppedAnimation<Color>(color),
                            ),
                          ),
                        ),
                        if (compact) ...[
                          const SizedBox(width: 6),
                          // Sem largura fixa nem ellipsis (#374): o rótulo
                          // de ocupação (LIVRE/ATENÇÃO/LOTADO) nunca trunca.
                          Text(
                            statusText,
                            maxLines: 1,
                            softWrap: false,
                            style: TextStyle(
                              fontFamily: JalapaoTheme.fontFamily,
                              color: color,
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 0.2,
                            ),
                          ),
                        ] else if (hint != null) ...[
                          const SizedBox(width: 8),
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 160),
                            child: Text(
                              hint!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontFamily: JalapaoTheme.fontFamily,
                                color: JalapaoTheme.textMuted,
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ],
              ),
            ],
          ),
        );
      },
    );

    final labeled = Semantics(
      label: capacity > 0
          ? 'Ocupação $occupancy de $capacity, $statusLabel'
          : 'Ocupação $occupancy, $statusLabel',
      child: content,
    );
    if (onLongPress == null) return labeled;
    return GestureDetector(onLongPress: onLongPress, child: labeled);
  }
}

/// Seletor de local slim: um botão de 48dp com largura controlada que abre menu.
class PlaceSelectorButton extends StatelessWidget {
  const PlaceSelectorButton({
    super.key,
    required this.places,
    required this.selected,
    required this.onSelected,
    this.maxWidth = 360,
  });

  final List<Place> places;
  final Place? selected;
  final ValueChanged<Place> onSelected;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    final current = selected;
    return ConstrainedBox(
      constraints: BoxConstraints(maxWidth: maxWidth),
      child: PopupMenuButton<Place>(
        tooltip: 'Selecionar local',
        onSelected: onSelected,
        itemBuilder: (_) => places
            .map(
              (p) => PopupMenuItem<Place>(
                value: p,
                height: JalapaoTheme.minTouch,
                child: Row(
                  children: [
                    PlaceIcon(place: p, size: 28),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        p.name,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
              ),
            )
            .toList(),
        child: Container(
          constraints: const BoxConstraints(minHeight: JalapaoTheme.minTouch),
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: BoxDecoration(
            color: JalapaoTheme.background,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: JalapaoTheme.outline, width: 1.5),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (current != null) ...[
                PlaceIcon(place: current, size: 26),
                const SizedBox(width: 8),
              ],
              Flexible(
                child: Text(
                  current?.name ?? 'Nenhum local ativo',
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: JalapaoTheme.textPrimary,
                    fontWeight: FontWeight.w700,
                    fontSize: 16,
                  ),
                ),
              ),
              const SizedBox(width: 6),
              const Icon(
                Icons.expand_more,
                color: JalapaoTheme.textMuted,
                size: 24,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Badge explícito de sincronização/offline integrado ao header (Jusak 2023).
/// Alvo ≥ 48dp, mostra estado honesto (`Sync OK`, `N pend.`, `Offline`,
/// `Sem locais`). `Sem locais`: o tablet não tem nenhum local ativo baixado
/// (com SEC-3 a listagem anônima volta vazia) — "Sync OK" ali enganava o
/// operador na tela de espera.
///
/// Tribunal das telas (#374): tocar era mudo — a hora mudava sem dizer se
/// havia pendências nem se algo subiu. Agora o toque mostra
/// `Sincronizando…` durante o ciclo e um aviso com o resultado
/// (pendências restantes, offline ou hora confirmada). Em tela estreita
/// (retrato) o rótulo encurta (`Sync 20:30`) para não espremer a
/// navegação; o rótulo semântico/tooltip mantém o texto completo.
class SyncBadge extends StatefulWidget {
  const SyncBadge({
    super.key,
    required this.pending,
    required this.hasError,
    required this.onTap,
    this.tooltip,
    this.noPlaces = false,
    this.lastSyncAt,
  });

  final int pending;
  final bool hasError;

  /// Ciclo de sync disparado pelo toque; o badge aguarda o futuro para
  /// mostrar progresso e resultado (antes o retorno era descartado).
  final FutureOr<void> Function() onTap;
  final String? tooltip;
  final bool noPlaces;

  /// Último sync confirmado pelo servidor (#321); null = ainda não
  /// sincronizou neste aparelho/sessão — nunca inventar horário.
  final DateTime? lastSyncAt;

  static const String noPlacesLabel = 'Sem locais';
  static const String noPlacesTooltip =
      'Nenhum local baixado neste tablet. Vincule a conta do posto ou '
      'aguarde a aprovação do gestor.';
  static const String syncingLabel = 'Sincronizando…';

  @override
  State<SyncBadge> createState() => _SyncBadgeState();
}

class _SyncBadgeState extends State<SyncBadge> {
  bool _syncing = false;

  Future<void> _handleTap() async {
    if (_syncing) return;
    setState(() => _syncing = true);
    try {
      await widget.onTap();
    } catch (_) {
      // O estado (erro/pendências) já vem das props do provider; o aviso
      // abaixo lê o retrato atualizado em vez de vazar a exceção.
    }
    if (!mounted) return;
    setState(() => _syncing = false);
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    final String message;
    if (widget.hasError) {
      message = widget.pending > 0
          ? 'Sem conexão — ${formatPendingOutboxLabel(widget.pending)} '
                'neste tablet'
          : 'Sem conexão — nada foi enviado agora';
    } else if (widget.pending > 0) {
      message =
          '${formatPendingOutboxLabel(widget.pending)} · '
          '${formatLastSyncLabel(widget.lastSyncAt)}';
    } else {
      message = widget.lastSyncAt == null
          ? 'Nada pendente para enviar'
          : '${formatLastSyncLabel(widget.lastSyncAt)} · nada pendente';
    }
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final bool showNoPlaces =
        !widget.hasError && widget.pending == 0 && widget.noPlaces;
    final bool alert = widget.hasError || widget.pending > 0 || showNoPlaces;
    final Color color = widget.hasError || showNoPlaces
        ? JalapaoTheme.warn
        : (widget.pending > 0
              ? JalapaoTheme.primaryDeep
              : JalapaoTheme.secondaryDeep);
    // Retrato/estreito: rótulo curto devolve largura à navegação (#374);
    // paisagem mantém o texto completo já validado em campo.
    final bool compact = MediaQuery.sizeOf(context).width < 720;
    final String fullLabel = widget.hasError
        ? 'Offline'
        : (widget.pending > 0
              ? '${widget.pending} pend.'
              : (showNoPlaces
                    ? SyncBadge.noPlacesLabel
                    : formatLastSyncLabel(widget.lastSyncAt)));
    final String label = _syncing
        ? SyncBadge.syncingLabel
        : (compact && !widget.hasError && widget.pending == 0 && !showNoPlaces
              ? formatLastSyncCompactLabel(widget.lastSyncAt)
              : fullLabel);

    return Tooltip(
      message: showNoPlaces
          ? SyncBadge.noPlacesTooltip
          : widget.tooltip ??
                (widget.hasError
                    ? 'Erro de sync'
                    : (widget.pending > 0
                          ? '${formatPendingOutboxLabel(widget.pending)} · '
                                '${formatLastSyncLabel(widget.lastSyncAt)}'
                          : '${formatLastSyncLabel(widget.lastSyncAt)} · '
                                'tocar para sincronizar')),
      child: Semantics(
        button: true,
        label: _syncing
            ? SyncBadge.syncingLabel
            : '$fullLabel. Tocar para sincronizar',
        child: Material(
          color: JalapaoTheme.background,
          borderRadius: BorderRadius.circular(12),
          child: InkWell(
            onTap: _syncing ? null : _handleTap,
            borderRadius: BorderRadius.circular(12),
            child: Container(
              constraints: const BoxConstraints(
                minWidth: JalapaoTheme.minTouch,
                minHeight: JalapaoTheme.minTouch,
              ),
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: alert ? color : JalapaoTheme.outline,
                  width: alert ? 2 : 1.5,
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_syncing)
                    SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.5,
                        color: color,
                      ),
                    )
                  else
                    Icon(
                      widget.hasError
                          ? Icons.cloud_off
                          : (showNoPlaces
                                ? Icons.location_off
                                : Icons.cloud_sync),
                      color: color,
                      size: 20,
                    ),
                  const SizedBox(width: 6),
                  Text(
                    label,
                    maxLines: 1,
                    softWrap: false,
                    style: TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      color: color,
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      fontFeatures: JalapaoTheme.tabularFigures,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Rótulo curto do último sync para retrato/tela estreita (#374): mesma
/// informação, menos largura. Nunca inventa horário.
String formatLastSyncCompactLabel(DateTime? lastSyncAt) {
  if (lastSyncAt == null) return 'Não sincronizou';
  final local = lastSyncAt.toLocal();
  final hh = local.hour.toString().padLeft(2, '0');
  final mm = local.minute.toString().padLeft(2, '0');
  return 'Sync $hh:$mm';
}

/// Rótulo do último sync confirmado (#321): hora local do aparelho ou
/// estado explícito quando ainda não houve sync confirmado.
String formatLastSyncLabel(DateTime? lastSyncAt) {
  if (lastSyncAt == null) return 'Ainda não sincronizou';
  final local = lastSyncAt.toLocal();
  final hh = local.hour.toString().padLeft(2, '0');
  final mm = local.minute.toString().padLeft(2, '0');
  return 'Sincronizado às $hh:$mm';
}

/// Rótulo por extenso para pendências na outbox (A05).
String formatPendingOutboxLabel(int pending) {
  if (pending <= 0) return '';
  return pending == 1
      ? '1 registro aguardando envio'
      : '$pending registros aguardando envio';
}

/// Ação do cabeçalho com ícone + rótulo curto (≥48dp e texto ≥14sp, A04/A05).
class HeaderActionButton extends StatelessWidget {
  const HeaderActionButton({
    super.key,
    required this.icon,
    required this.label,
    required this.tooltip,
    required this.onPressed,
    this.color = JalapaoTheme.textPrimary,
  });

  final IconData icon;
  final String label;
  final String tooltip;
  final VoidCallback onPressed;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          onTap: onPressed,
          borderRadius: BorderRadius.circular(10),
          child: Container(
            constraints: const BoxConstraints(
              minWidth: JalapaoTheme.minTouch,
              minHeight: JalapaoTheme.minTouch,
            ),
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, color: color, size: 20),
                const SizedBox(height: 2),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: color,
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    height: 1.1,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Faixa visível quando há registros na outbox aguardando envio (A05).
class PendingOutboxBanner extends StatelessWidget {
  const PendingOutboxBanner({
    super.key,
    required this.pending,
    required this.onTap,
  });

  final int pending;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    if (pending <= 0) return const SizedBox.shrink();
    return Material(
      color: JalapaoTheme.primaryDeep,
      child: InkWell(
        onTap: onTap,
        child: Container(
          width: double.infinity,
          constraints: const BoxConstraints(minHeight: JalapaoTheme.minTouch),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            children: [
              const Icon(
                Icons.cloud_upload_outlined,
                color: JalapaoTheme.onPrimary,
                size: 20,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  formatPendingOutboxLabel(pending),
                  style: const TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: JalapaoTheme.onPrimary,
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    fontFeatures: JalapaoTheme.tabularFigures,
                  ),
                ),
              ),
              const Text(
                'TOQUE P/ ENVIAR',
                style: TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  color: JalapaoTheme.onPrimary,
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Ícone de pessoas com contador — substitui `List.generate(paxQty, 👤)`.
class PaxCount extends StatelessWidget {
  const PaxCount({
    super.key,
    required this.count,
    this.color = JalapaoTheme.textPrimary,
    this.size = 28,
  });

  final int count;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.person, color: color, size: size),
        const SizedBox(width: 4),
        Text(
          '×$count',
          style: TextStyle(
            fontFamily: JalapaoTheme.fontFamily,
            color: color,
            fontSize: size * 0.8,
            fontWeight: FontWeight.w700,
            fontFeatures: JalapaoTheme.tabularFigures,
          ),
        ),
      ],
    );
  }
}

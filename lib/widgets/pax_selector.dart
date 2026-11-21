import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../theme/jalapao_theme.dart';

class PaxSelector extends StatefulWidget {
  final int maxPax;
  final int selectedCount;
  final ValueChanged<int> onChanged;
  final Color activeColor;
  final String label;

  const PaxSelector({
    super.key,
    this.maxPax = 30,
    required this.selectedCount,
    required this.onChanged,
    this.activeColor = JalapaoTheme.primaryDeep,
    this.label = 'Pessoas',
  });

  @override
  State<PaxSelector> createState() => _PaxSelectorState();
}

class _PaxSelectorState extends State<PaxSelector> {
  Timer? _holdTimer;

  void _emit(int next) {
    if (next == widget.selectedCount) return;
    HapticFeedback.selectionClick();
    widget.onChanged(next);
  }

  void _startHold(int delta) {
    _holdTimer = Timer.periodic(const Duration(milliseconds: 80), (_) {
      final next = (widget.selectedCount + delta).clamp(0, widget.maxPax);
      if (next != widget.selectedCount) widget.onChanged(next);
    });
  }

  void _stopHold() {
    _holdTimer?.cancel();
    _holdTimer = null;
  }

  @override
  void dispose() {
    _holdTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Contador grande com largura fixa tabular
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 160),
          transitionBuilder: (child, anim) =>
              ScaleTransition(scale: anim, child: child),
          child: Text(
            '${widget.selectedCount}',
            key: ValueKey(widget.selectedCount),
            style: Theme.of(context).textTheme.displayLarge?.copyWith(
              fontSize: 56,
              fontWeight: FontWeight.w700,
              fontFeatures: JalapaoTheme.tabularFigures,
              color: widget.selectedCount > 0
                  ? widget.activeColor
                  : JalapaoTheme.textFaint,
            ),
          ),
        ),
        Text(
          widget.label,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
            color: JalapaoTheme.textMuted,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 14),
        // Chips de atalho para valores comuns (1/2/4/10) — ≥48dp
        _buildQuickChips(),
        const SizedBox(height: 14),
        // Botões −/+ (64×64dp) com long-press e feedback tátil/visual
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _HoldButton(
              icon: Icons.remove,
              tooltip: 'Diminuir quantidade',
              color: widget.activeColor,
              onTap: () =>
                  _emit((widget.selectedCount - 1).clamp(0, widget.maxPax)),
              onHoldStart: () => _startHold(-1),
              onHoldEnd: _stopHold,
            ),
            Flexible(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    '${widget.selectedCount} / ${widget.maxPax}',
                    style: const TextStyle(
                      fontFamily: JalapaoTheme.fontFamily,
                      fontSize: 14,
                      color: JalapaoTheme.textMuted,
                      fontWeight: FontWeight.w700,
                      fontFeatures: JalapaoTheme.tabularFigures,
                    ),
                  ),
                ),
              ),
            ),
            _HoldButton(
              icon: Icons.add,
              tooltip: 'Aumentar quantidade',
              color: widget.activeColor,
              onTap: () =>
                  _emit((widget.selectedCount + 1).clamp(0, widget.maxPax)),
              onHoldStart: () => _startHold(1),
              onHoldEnd: _stopHold,
            ),
          ],
        ),
      ],
    );
  }

  /// Chips de atalho para seleção rápida: 1, 2, 4, 10.
  /// Preserva contraste ≥4.5:1 (verificado em `test/widgets/field_controls_test.dart`).
  Widget _buildQuickChips() {
    final chips = [1, 2, 4, 10].where((v) => v <= widget.maxPax).toList();
    if (chips.isEmpty) return const SizedBox.shrink();

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      alignment: WrapAlignment.center,
      children: chips.map((v) {
        final bool selected = widget.selectedCount == v;
        return InkWell(
          onTap: () => _emit(v),
          borderRadius: BorderRadius.circular(14),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 140),
            constraints: const BoxConstraints(
              minWidth: JalapaoTheme.minTouch,
              minHeight: JalapaoTheme.minTouch,
            ),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            decoration: BoxDecoration(
              color: selected
                  ? JalapaoTheme.surface
                  : JalapaoTheme.textSync.withValues(alpha: 0.06),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: selected ? widget.activeColor : JalapaoTheme.outline,
                width: selected ? 2.5 : 1.5,
              ),
            ),
            child: Center(
              widthFactor: 1,
              heightFactor: 1,
              child: Text(
                '$v',
                style: TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  fontFeatures: JalapaoTheme.tabularFigures,
                  color: selected
                      ? widget.activeColor
                      : JalapaoTheme.textPrimary,
                ),
              ),
            ),
          ),
        );
      }).toList(),
    );
  }
}

class _HoldButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final Color color;
  final VoidCallback onTap;
  final VoidCallback onHoldStart;
  final VoidCallback onHoldEnd;

  const _HoldButton({
    required this.icon,
    required this.tooltip,
    required this.color,
    required this.onTap,
    required this.onHoldStart,
    required this.onHoldEnd,
  });

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(16),
        child: GestureDetector(
          onLongPressStart: (_) => onHoldStart(),
          onLongPressEnd: (_) => onHoldEnd(),
          onLongPressCancel: onHoldEnd,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(16),
            child: Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: color, width: 2),
              ),
              child: Icon(icon, color: color, size: 30),
            ),
          ),
        ),
      ),
    );
  }
}

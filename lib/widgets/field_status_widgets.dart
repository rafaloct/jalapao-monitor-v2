import 'package:material_ui/material_ui.dart';

import '../theme/jalapao_theme.dart';

/// Faixa operacional baseada em regras visíveis (Putjorn 2025 + Neubig 2024).
///
/// Comunica em uma linha: estado semáforo (ícone + texto), regra/diretriz
/// imediata para o operador e, opcionalmente, informação de próximo ciclo
/// (Bollenbach 2024).
class FieldDirectiveBanner extends StatelessWidget {
  const FieldDirectiveBanner({
    super.key,
    required this.occupancy,
    required this.capacity,
    this.trailing,
  });

  final int occupancy;
  final int capacity;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final color = JalapaoTheme.occupancyColor(occupancy, capacity);
    final icon = JalapaoTheme.occupancyIcon(occupancy, capacity);
    final label = JalapaoTheme.occupancyStatusLabel(occupancy, capacity);
    final directive = JalapaoTheme.occupancyDirective(occupancy, capacity);
    final isFull = capacity > 0 && occupancy >= capacity;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
      decoration: BoxDecoration(
        color: isFull ? color : JalapaoTheme.surfaceMuted,
        border: Border(
          bottom: BorderSide(
            color: isFull ? color : JalapaoTheme.outline.withValues(alpha: 0.6),
            width: 1.5,
          ),
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: isFull ? JalapaoTheme.surface : color,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  icon,
                  size: 16,
                  color: isFull ? color : JalapaoTheme.onPrimary,
                ),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: TextStyle(
                    fontFamily: JalapaoTheme.fontFamily,
                    color: isFull ? color : JalapaoTheme.onPrimary,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.6,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              directive,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: isFull
                    ? JalapaoTheme.onPrimary
                    : JalapaoTheme.textPrimary,
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          if (trailing != null) ...[const SizedBox(width: 12), trailing!],
        ],
      ),
    );
  }
}

/// Estado vazio calmo e explícito compartilhado entre colunas operacionais.
class FieldEmptyState extends StatelessWidget {
  const FieldEmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.color,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: JalapaoTheme.surface,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: color.withValues(alpha: 0.35),
                    width: 1.5,
                  ),
                ),
                child: Icon(icon, size: 36, color: color),
              ),
              const SizedBox(height: 12),
              Text(
                title,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  color: color,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                subtitle,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontFamily: JalapaoTheme.fontFamily,
                  fontSize: 13,
                  color: JalapaoTheme.textMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Pílula semântica de alto contraste (≥4.5:1) para status/tag.
class StatusPill extends StatelessWidget {
  const StatusPill({
    super.key,
    required this.label,
    required this.color,
    this.icon,
    this.solid = false,
  });

  final String label;
  final Color color;
  final IconData? icon;
  final bool solid;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: solid ? color : JalapaoTheme.surface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color, width: 1.5),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: solid ? JalapaoTheme.onPrimary : color),
            const SizedBox(width: 4),
          ],
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                color: solid ? JalapaoTheme.onPrimary : color,
                fontSize: 12,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.4,
                fontFeatures: JalapaoTheme.tabularFigures,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

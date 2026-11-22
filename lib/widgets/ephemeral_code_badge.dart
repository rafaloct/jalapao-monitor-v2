import 'package:material_ui/material_ui.dart';

import '../theme/jalapao_theme.dart';

/// Selo informativo somente-leitura exibindo o código efêmero (`G-###`)
/// gerado automaticamente no registro, substituindo campos de texto livre
/// com nomes de famílias/visitantes (LGPD art. 6º, III · Dec. 099/2026 art. 16).
class EphemeralCodeBadge extends StatelessWidget {
  const EphemeralCodeBadge({super.key, required this.code});

  final String code;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: JalapaoTheme.surfaceMuted,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: JalapaoTheme.outline, width: 1.5),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: JalapaoTheme.secondaryDeep,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              code,
              style: const TextStyle(
                color: JalapaoTheme.onPrimary,
                fontSize: 16,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.6,
                fontFeatures: JalapaoTheme.tabularFigures,
              ),
            ),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Código efêmero automático',
                  style: TextStyle(
                    color: JalapaoTheme.textPrimary,
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                SizedBox(height: 2),
                Text(
                  'Sem nome pessoal ou CPF · LGPD art. 6º, III',
                  style: TextStyle(
                    color: JalapaoTheme.textMuted,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
          const Icon(
            Icons.verified_user_outlined,
            color: JalapaoTheme.secondaryDeep,
            size: 20,
          ),
        ],
      ),
    );
  }
}

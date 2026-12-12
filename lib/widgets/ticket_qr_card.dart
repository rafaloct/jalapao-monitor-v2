/// Cartao de exibicao de ticket TLP1 com QR + selo comercial obrigatorio
/// (PAY-4). Usado na emissao/reenvio do comprovante — o selo
/// `COMPROVANTE COMERCIAL` acompanha o QR sempre (curadoria D4).
library;

import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../services/payments/jlpay1.dart';
import '../theme/jalapao_theme.dart';
import '../utils/brt.dart';

class TicketQrCard extends StatelessWidget {
  /// Conteudo integral do QR (`<payload>|<sig>`).
  final String qrText;

  /// Nome de exibicao do produto (ex.: `Entrada adulto`).
  final String productLabel;

  /// Validade UTC do ticket — exibida em horario local.
  final DateTime validUntil;

  const TicketQrCard({
    super.key,
    required this.qrText,
    required this.productLabel,
    required this.validUntil,
  });

  @override
  Widget build(BuildContext context) {
    final local = brtWall(validUntil); // Brasília
    String two(int v) => v.toString().padLeft(2, '0');
    final validade =
        'Válido até ${two(local.day)}/${two(local.month)} '
        '${two(local.hour)}:${two(local.minute)}';
    return Card(
      color: JalapaoTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              productLabel,
              style: const TextStyle(
                fontFamily: JalapaoTheme.fontFamily,
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: JalapaoTheme.textPrimary,
              ),
            ),
            const SizedBox(height: 12),
            QrImageView(
              data: qrText,
              version: QrVersions.auto,
              size: 220,
              eyeStyle: const QrEyeStyle(
                eyeShape: QrEyeShape.square,
                color: JalapaoTheme.textPrimary,
              ),
              dataModuleStyle: const QrDataModuleStyle(
                dataModuleShape: QrDataModuleShape.square,
                color: JalapaoTheme.textPrimary,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              validade,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w600,
                color: JalapaoTheme.textMuted,
              ),
            ),
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 10),
              decoration: BoxDecoration(
                color: JalapaoTheme.accent.withValues(alpha: 0.25),
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: JalapaoTheme.accentDeep),
              ),
              child: const Text(
                kCommercialDisclaimer,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.2,
                  color: JalapaoTheme.textPrimary,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

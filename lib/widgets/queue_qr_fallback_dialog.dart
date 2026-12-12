import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../theme/jalapao_theme.dart';

/// QUEUE-01 fallback sem impressora: QR `/fila/<token>` grande na tela do
/// tablet para o turista fotografar com o celular.
///
/// Layout dos botões dentro da coluna de `content` — NÃO em `actions` com
/// `double.infinity`: o OverflowBar horizontal do AlertDialog estoura em
/// 39px quando dois filhos pedem largura infinita (regressão reproduzida
/// no Firebase Test Lab, tangorpro retrato, 2026-12-10). Na coluna de
/// conteúdo a largura total é bounded pelo próprio diálogo.
class QueueQrFallbackDialog extends StatelessWidget {
  const QueueQrFallbackDialog({
    super.key,
    required this.groupCode,
    required this.url,
    required this.canReprint,
    this.onReprint,
  });

  final String groupCode;
  final String url;
  final bool canReprint;
  final VoidCallback? onReprint;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: JalapaoTheme.background,
      title: Text('$groupCode — acompanhar a fila'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'O turista aponta a camera do celular para este QR e '
            'acompanha a posicao na fila em tempo real.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, color: JalapaoTheme.textMuted),
          ),
          const SizedBox(height: 14),
          Center(
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
              ),
              // Tamanho fixo: o AlertDialog mede a largura dos filhos
              // (IntrinsicWidth) e o QrImageView usa LayoutBuilder, que não
              // responde a essa medida — o diálogo inteiro deixava de
              // desenhar e só o fundo escuro aparecia (tablet, 12/12).
              child: SizedBox(
                width: 220,
                height: 220,
                child: QrImageView(
                  data: url,
                  version: QrVersions.auto,
                  size: 220,
                ),
              ),
            ),
          ),
          const SizedBox(height: 16),
          if (canReprint) ...[
            OutlinedButton.icon(
              onPressed: onReprint,
              icon: const Icon(Icons.print),
              label: const Text('REIMPRIMIR PAPEL'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(double.infinity, 48),
              ),
            ),
            const SizedBox(height: 8),
          ],
          ElevatedButton(
            onPressed: () => Navigator.of(context).pop(),
            style: ElevatedButton.styleFrom(
              backgroundColor: JalapaoTheme.primaryDeep,
              foregroundColor: JalapaoTheme.onPrimary,
              minimumSize: const Size(double.infinity, 48),
            ),
            child: const Text('FECHAR'),
          ),
        ],
      ),
    );
  }
}

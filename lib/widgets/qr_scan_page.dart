/// Leitura de QR pela câmera do tablet. Devolve o texto do primeiro código
/// lido (`Navigator.pop(context, valor)`) ou `null` se o operador voltar.
///
/// Campo: luz forte ou fraca na portaria — botão de lanterna; sem
/// permissão/câmera, mensagem clara e a colagem manual segue disponível na
/// tela que chamou.
library;

import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../theme/jalapao_theme.dart';

Future<String?> scanQr(BuildContext context, {String title = 'Ler QR'}) =>
    Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => QrScanPage(title: title)),
    );

class QrScanPage extends StatefulWidget {
  final String title;

  const QrScanPage({super.key, this.title = 'Ler QR'});

  @override
  State<QrScanPage> createState() => _QrScanPageState();
}

class _QrScanPageState extends State<QrScanPage> {
  final MobileScannerController _controller = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  bool _done = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture capture) {
    if (_done) return;
    for (final b in capture.barcodes) {
      final v = b.rawValue;
      if (v != null && v.trim().isNotEmpty) {
        _done = true;
        Navigator.of(context).pop(v.trim());
        return;
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        title: Text(widget.title),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
        actions: [
          IconButton(
            tooltip: 'Lanterna',
            iconSize: 28,
            onPressed: () => _controller.toggleTorch(),
            icon: const Icon(Icons.flashlight_on),
          ),
        ],
      ),
      body: Stack(
        fit: StackFit.expand,
        children: [
          MobileScanner(
            controller: _controller,
            onDetect: _onDetect,
            errorBuilder: (context, error) => Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Text(
                  error.errorCode == MobileScannerErrorCode.permissionDenied
                      ? 'Sem permissão para usar a câmera.\n'
                            'Libere nas configurações do Android ou volte e '
                            'cole o conteúdo do QR.'
                      : 'Câmera indisponível neste aparelho.\n'
                            'Volte e cole o conteúdo do QR.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 18),
                ),
              ),
            ),
          ),
          // Moldura de mira.
          IgnorePointer(
            child: Center(
              child: Container(
                width: 280,
                height: 280,
                decoration: BoxDecoration(
                  border: Border.all(color: JalapaoTheme.accent, width: 4),
                  borderRadius: BorderRadius.circular(20),
                ),
              ),
            ),
          ),
          const Positioned(
            left: 0,
            right: 0,
            bottom: 32,
            child: Text(
              'Aponte para o QR do comprovante',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Colors.white,
                fontSize: 18,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

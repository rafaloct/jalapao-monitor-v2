import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../services/device_session.dart';
import '../theme/jalapao_theme.dart';
import 'posto_account_button.dart';

/// Aviso no topo da tela de espera de um tablet sem local aprovado.
///
/// Com o acesso anônimo fechado (SEC-3), um tablet novo ou zerado só baixa
/// os locais depois de vinculado a uma conta de posto. Por isso o botão de
/// vínculo aparece aqui também, e não só na tela de escolha do local, que
/// esse tablet nunca chega a ver.
class NoApprovedPlaceBanner extends StatelessWidget {
  const NoApprovedPlaceBanner({super.key});

  @override
  Widget build(BuildContext context) {
    final session = context.watch<DeviceSession?>();
    final needsLink = session != null && !session.isLinked;
    return Material(
      color: JalapaoTheme.surface,
      child: SafeArea(
        bottom: false,
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: const BoxDecoration(
            border: Border(
              bottom: BorderSide(color: JalapaoTheme.warn, width: 2),
            ),
          ),
          child: Row(
            children: [
              const Icon(Icons.warning_amber_rounded, color: JalapaoTheme.warn),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Nenhum local aprovado vinculado a este tablet',
                      style: TextStyle(
                        color: JalapaoTheme.textPrimary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      needsLink
                          ? 'Vincule a conta do posto para baixar os locais. '
                                'Enquanto isso, o painel abre no modo padrão '
                                'de fervedouro.'
                          : 'Peça ao gestor para aprovar e vincular um local. '
                                'Enquanto isso, o painel abre no modo padrão '
                                'de fervedouro.',
                      style: const TextStyle(
                        color: JalapaoTheme.textMuted,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),
              if (needsLink) ...[
                const SizedBox(width: 12),
                ElevatedButton.icon(
                  key: const Key('no_place_link_posto'),
                  onPressed: () => showPostoAccountDialog(context, session),
                  icon: const Icon(Icons.badge_outlined),
                  label: const Text('VINCULAR CONTA DO POSTO'),
                ),
              ] else if (session != null)
                const PostoAccountButton(),
            ],
          ),
        ),
      ),
    );
  }
}

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/visit_provider.dart';
import '../theme/jalapao_theme.dart';
import 'activation_screen.dart';
import '../widgets/field_status_widgets.dart';

/// Tela de configuração inicial — identifica o tablet com um ID único.
/// NÃO cria places: essa é responsabilidade exclusiva do gestor via Hub.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final _tabletIdController = TextEditingController();

  @override
  void initState() {
    super.initState();
    final provider = context.read<VisitProvider>();
    if (provider.tabletId.isNotEmpty) {
      _tabletIdController.text = provider.tabletId;
    }
  }

  @override
  void dispose() {
    _tabletIdController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final tabletId = _tabletIdController.text.trim();
    if (tabletId.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Digite o ID deste Tablet (ex: TAB-01)'),
          backgroundColor: JalapaoTheme.danger,
        ),
      );
      return;
    }

    HapticFeedback.mediumImpact();
    // Apenas identifica o tablet — places são gerenciados pelo gestor via Hub
    await context.read<VisitProvider>().saveConfig(
      atrativo: '',
      tabletId: tabletId,
      poolCapacity: 6,
      bathTimeMinutes: 20,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: Container(
                padding: const EdgeInsets.all(32),
                decoration: BoxDecoration(
                  color: JalapaoTheme.surface,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: JalapaoTheme.outline, width: 1.5),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const StatusPill(
                      icon: Icons.tablet_android,
                      label: 'PASSO 1 DE 2 · IDENTIFICAÇÃO DO TABLET',
                      color: JalapaoTheme.primaryDeep,
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: JalapaoTheme.secondaryDeep.withValues(
                          alpha: 0.12,
                        ),
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: const Icon(
                        Icons.water,
                        size: 52,
                        color: JalapaoTheme.secondaryDeep,
                      ),
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Jalapão Monitor',
                      style: TextStyle(
                        fontSize: 34,
                        fontWeight: FontWeight.w700,
                        color: JalapaoTheme.textPrimary,
                        letterSpacing: -0.5,
                      ),
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Configuração do Tablet de Campo',
                      style: TextStyle(
                        fontSize: 16,
                        color: JalapaoTheme.textMuted,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 28),
                    const Align(
                      alignment: Alignment.centerLeft,
                      child: Text(
                        'ID DO TABLET',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: JalapaoTheme.primaryDeep,
                          letterSpacing: 1.2,
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _tabletIdController,
                      style: const TextStyle(
                        color: JalapaoTheme.textPrimary,
                        fontSize: 22,
                        fontWeight: FontWeight.w700,
                      ),
                      textAlign: TextAlign.center,
                      decoration: const InputDecoration(hintText: 'Ex: TAB-01'),
                    ),
                    const SizedBox(height: 16),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: JalapaoTheme.surfaceMuted,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Row(
                        children: [
                          Icon(
                            Icons.offline_pin_outlined,
                            color: JalapaoTheme.secondaryDeep,
                            size: 20,
                          ),
                          SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Operação offline garantida: registros ficam salvos localmente e sincronizam quando houver sinal. Locais são cadastrados pelo gestor.',
                              style: TextStyle(
                                fontSize: 14,
                                color: JalapaoTheme.textMuted,
                                height: 1.35,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 28),
                    SizedBox(
                      width: double.infinity,
                      height: 60,
                      child: ElevatedButton.icon(
                        onPressed: _save,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: JalapaoTheme.primaryDeep,
                          foregroundColor: JalapaoTheme.onPrimary,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        icon: const Icon(Icons.check_circle, size: 26),
                        label: const Text(
                          'SALVAR E INICIAR',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.6,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      height: 52,
                      child: OutlinedButton.icon(
                        key: const Key('onboarding_activation'),
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => const ActivationScreen(),
                          ),
                        ),
                        icon: const Icon(Icons.vpn_key_outlined),
                        label: const Text(
                          'TENHO CHAVE DE ATIVAÇÃO',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.4,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

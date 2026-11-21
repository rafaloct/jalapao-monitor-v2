import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../services/auth_service.dart';
import '../theme/jalapao_theme.dart';
import 'gestor_screen.dart';

/// Tela de login exclusiva para o gestor.
/// Usa autenticação PocketBase (users collection).
class GestorLoginScreen extends StatefulWidget {
  const GestorLoginScreen({super.key});

  @override
  State<GestorLoginScreen> createState() => _GestorLoginScreenState();
}

class _GestorLoginScreenState extends State<GestorLoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailTEC = TextEditingController();
  final _passwordTEC = TextEditingController();
  bool _loading = false;
  bool _obscurePassword = true;
  bool _showTechHint =
      false; // colapsado por padrão — revealing only on long press

  Future<void> _login() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _loading = true);

    final authService = context.read<AuthService>();
    final error = await authService.login(
      _emailTEC.text.trim(),
      _passwordTEC.text,
    );

    if (!mounted) return;
    setState(() => _loading = false);

    if (error != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error), backgroundColor: JalapaoTheme.danger),
      );
    } else {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const GestorScreen()),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: const Text('Acesso do Gestor'),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
        actions: [
          // Hint técnico — visível APENAS com long press (invisível ao visitante)
          GestureDetector(
            onLongPress: () => setState(() => _showTechHint = !_showTechHint),
            behavior: HitTestBehavior.opaque,
            child: const SizedBox(
              width: JalapaoTheme.minTouch,
              height: JalapaoTheme.minTouch,
              child: Center(
                child: Icon(
                  Icons.info_outline,
                  color: JalapaoTheme.onPrimary,
                  semanticLabel: 'Informações técnicas',
                ),
              ),
            ),
          ),
        ],
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(28),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 460),
            child: Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: JalapaoTheme.surface,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: JalapaoTheme.outline, width: 1.5),
              ),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(18),
                      decoration: BoxDecoration(
                        color: JalapaoTheme.surfaceMuted,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Column(
                        children: [
                          Icon(
                            Icons.admin_panel_settings,
                            size: 48,
                            color: JalapaoTheme.primaryDeep,
                          ),
                          SizedBox(height: 8),
                          Text(
                            'Painel do Gestor',
                            style: TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.w700,
                              color: JalapaoTheme.primaryDeep,
                            ),
                          ),
                          SizedBox(height: 4),
                          Text(
                            'Aprovação de locais e monitoramento territorial',
                            style: TextStyle(
                              fontSize: 13,
                              color: JalapaoTheme.textMuted,
                              fontWeight: FontWeight.w600,
                            ),
                            textAlign: TextAlign.center,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 24),
                    TextFormField(
                      controller: _emailTEC,
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Email do gestor',
                        prefixIcon: Icon(Icons.email_outlined),
                      ),
                      validator: (v) {
                        if (v == null || v.isEmpty) return 'Campo obrigatório';
                        if (!v.contains('@')) return 'Email inválido';
                        return null;
                      },
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _passwordTEC,
                      obscureText: _obscurePassword,
                      textInputAction: TextInputAction.done,
                      onFieldSubmitted: (_) => _login(),
                      decoration: InputDecoration(
                        labelText: 'Senha',
                        prefixIcon: const Icon(Icons.lock_outlined),
                        suffixIcon: IconButton(
                          tooltip: _obscurePassword
                              ? 'Mostrar senha'
                              : 'Ocultar senha',
                          icon: Icon(
                            _obscurePassword
                                ? Icons.visibility_off
                                : Icons.visibility,
                          ),
                          onPressed: () => setState(
                            () => _obscurePassword = !_obscurePassword,
                          ),
                        ),
                      ),
                      validator: (v) =>
                          v == null || v.isEmpty ? 'Campo obrigatório' : null,
                    ),
                    const SizedBox(height: 24),
                    SizedBox(
                      height: 54,
                      child: ElevatedButton(
                        onPressed: _loading ? null : _login,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: JalapaoTheme.primaryDeep,
                          foregroundColor: JalapaoTheme.onPrimary,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        child: _loading
                            ? const SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: JalapaoTheme.onPrimary,
                                ),
                              )
                            : const Text(
                                'ENTRAR',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: 1,
                                ),
                              ),
                      ),
                    ),
                    if (_showTechHint) ...[
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: JalapaoTheme.surfaceMuted,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: JalapaoTheme.warn,
                            width: 1.5,
                          ),
                        ),
                        child: const Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Info técnica (manter confidencial)',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: JalapaoTheme.warn,
                              ),
                            ),
                            SizedBox(height: 6),
                            Text(
                              '• Credenciais: ver gestor responsável\n'
                              '• PocketBase Admin: acesso restrito\n'
                              '• Suporte técnico: configurações do app',
                              style: TextStyle(
                                fontSize: 12,
                                color: JalapaoTheme.textMuted,
                                height: 1.5,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _emailTEC.dispose();
    _passwordTEC.dispose();
    super.dispose();
  }
}

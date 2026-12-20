import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/place_provider.dart';
import '../providers/visit_provider.dart';
import '../services/activation_service.dart';
import '../services/device_session.dart';
import '../theme/jalapao_theme.dart';

/// ACT-1 — "ativar com chave": o atrativo que instalou o app pela faixa
/// de teste da Play entra com a conta dele e digita a chave entregue pela
/// TrioVia (demo day/presencial), sem instalar MDM no local. O resgate
/// vincula conta+aparelho ao place em período de teste e a tela mostra
/// "teste até dd/mm".
class ActivationScreen extends StatefulWidget {
  final ActivationService? service;

  const ActivationScreen({super.key, this.service});

  @override
  State<ActivationScreen> createState() => _ActivationScreenState();
}

class _ActivationScreenState extends State<ActivationScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _key = TextEditingController();
  bool _busy = false;
  String? _error;
  ActivationResult? _result;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _key.dispose();
    super.dispose();
  }

  Future<void> _activate() async {
    final session = context.read<DeviceSession>();
    final places = context.read<PlaceProvider?>();
    final tabletId = context.read<VisitProvider?>()?.tabletId ?? '';
    setState(() {
      _busy = true;
      _error = null;
      _result = null;
    });
    try {
      // Conta do atrativo/posto primeiro: o resgate exige o token dela.
      if (!session.isLinked) {
        final err = await session.link(_email.text, _password.text);
        if (err != null) {
          if (mounted) {
            setState(() {
              _busy = false;
              _error = err;
            });
          }
          return;
        }
      } else {
        await session.ensureFresh();
      }
      final result = await (widget.service ?? ActivationService()).redeem(
        key: _key.text,
        authToken: session.store.token,
        deviceLabel: tabletId.isEmpty ? 'app' : tabletId,
      );
      // Baixa os locais já com a conta vinculada e entra direto no place
      // do trial quando ele já está aprovado/baixado neste aparelho.
      if (places != null) {
        await places.syncDownActivePlaces();
        if (places.getPlace(result.placeId)?.status == 'active') {
          await places.setActiveSession(result.placeId);
        }
      }
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      setState(() {
        _busy = false;
        _result = result;
        _key.clear();
      });
    } on ActivationException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Sem conexão com o servidor. Tente de novo com sinal.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<DeviceSession>();
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: const Text('Ativar com chave'),
        backgroundColor: JalapaoTheme.surface,
        foregroundColor: JalapaoTheme.textPrimary,
      ),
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
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(
                      Icons.vpn_key_outlined,
                      size: 44,
                      color: JalapaoTheme.secondaryDeep,
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Ativar período de teste',
                      style: TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w700,
                        color: JalapaoTheme.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      session.isLinked
                          ? 'Conta vinculada: ${session.email}. Digite a '
                                'chave entregue pela TrioVia para liberar '
                                'os recursos reais neste aparelho.'
                          : 'Entre com a conta do atrativo e digite a '
                                'chave entregue pela TrioVia para liberar '
                                'os recursos reais neste aparelho, sem '
                                'instalar nada no local.',
                      style: const TextStyle(
                        fontSize: 15,
                        color: JalapaoTheme.textMuted,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 24),
                    if (!session.isLinked) ...[
                      TextField(
                        key: const Key('activation_email'),
                        controller: _email,
                        keyboardType: TextInputType.emailAddress,
                        autocorrect: false,
                        decoration: const InputDecoration(
                          labelText: 'E-mail da conta do atrativo',
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        key: const Key('activation_password'),
                        controller: _password,
                        obscureText: true,
                        decoration: const InputDecoration(labelText: 'Senha'),
                      ),
                      const SizedBox(height: 12),
                    ],
                    TextField(
                      key: const Key('activation_key'),
                      controller: _key,
                      autocorrect: false,
                      textCapitalization: TextCapitalization.characters,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.2,
                      ),
                      textAlign: TextAlign.center,
                      decoration: const InputDecoration(
                        labelText: 'Chave de ativação',
                        hintText: 'JM-XXXX-XXXX-XXXX-XXXX',
                      ),
                      onSubmitted: (_) => _busy ? null : _activate(),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      Text(
                        _error!,
                        key: const Key('activation_error'),
                        style: const TextStyle(
                          color: JalapaoTheme.warn,
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                        ),
                      ),
                    ],
                    if (_result != null) ...[
                      const SizedBox(height: 16),
                      Container(
                        key: const Key('activation_success'),
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: JalapaoTheme.ok.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          'Ativado: ${_result!.trialUntilLabel}. '
                          'O local do teste já foi selecionado quando '
                          'estava aprovado neste aparelho.',
                          style: const TextStyle(
                            color: JalapaoTheme.textPrimary,
                            fontWeight: FontWeight.w700,
                            fontSize: 15,
                            height: 1.35,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 24),
                    SizedBox(
                      width: double.infinity,
                      height: 58,
                      child: ElevatedButton.icon(
                        key: const Key('activation_submit'),
                        onPressed: _busy ? null : _activate,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: JalapaoTheme.primaryDeep,
                          foregroundColor: JalapaoTheme.onPrimary,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        icon: const Icon(Icons.check_circle, size: 24),
                        label: Text(
                          _busy ? 'ATIVANDO…' : 'ATIVAR',
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.6,
                          ),
                        ),
                      ),
                    ),
                    if (_result != null) ...[
                      const SizedBox(height: 12),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton(
                          onPressed: () => Navigator.of(context).maybePop(),
                          child: const Text('CONTINUAR'),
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
}

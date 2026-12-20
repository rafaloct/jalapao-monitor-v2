import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/place_provider.dart';
import '../screens/activation_screen.dart';
import '../services/device_session.dart';
import '../theme/jalapao_theme.dart';

/// Abre o diálogo de vínculo da conta do posto. Também usado pela tela de
/// espera de tablet sem local: com o acesso anônimo fechado (SEC-3), um
/// tablet novo só baixa os locais depois de vinculado.
Future<void> showPostoAccountDialog(
  BuildContext context,
  DeviceSession session,
) {
  return showDialog<void>(
    context: context,
    barrierLabel: 'Fechar',
    builder: (_) => ChangeNotifierProvider<DeviceSession>.value(
      value: session,
      child: const _PostoAccountDialog(),
    ),
  );
}

/// Botão "Conta do posto" (tela de escolha do local). Vincula o tablet a uma
/// conta `posto-NN` uma única vez; depois mostra a qual conta está ligado.
/// Sem [DeviceSession] na árvore (testes de widget), não aparece.
class PostoAccountButton extends StatelessWidget {
  const PostoAccountButton({super.key});

  @override
  Widget build(BuildContext context) {
    final session = context.watch<DeviceSession?>();
    if (session == null) return const SizedBox.shrink();
    final problem = session.lastError != null;
    final color = !session.isLinked
        ? JalapaoTheme.textMuted
        : (problem ? JalapaoTheme.warn : JalapaoTheme.ok);
    return IconButton(
      onPressed: () => showPostoAccountDialog(context, session),
      icon: Icon(
        session.isLinked ? Icons.verified_user : Icons.badge_outlined,
        color: color,
      ),
      tooltip: session.isLinked
          ? 'Conta do posto: ${session.email}'
          : 'Conta do posto (não vinculada)',
    );
  }
}

class _PostoAccountDialog extends StatefulWidget {
  const _PostoAccountDialog();

  @override
  State<_PostoAccountDialog> createState() => _PostoAccountDialogState();
}

class _PostoAccountDialogState extends State<_PostoAccountDialog> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _link(DeviceSession session) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final err = await session.link(_email.text, _password.text);
    if (!mounted) return;
    if (err == null) {
      // Baixa os locais já com o token do posto: sem isso o tablet novo
      // seguia na tela de espera até o próximo ciclo de sync.
      unawaited(
        Provider.of<PlaceProvider?>(
              context,
              listen: false,
            )?.syncDownActivePlaces() ??
            Future<void>.value(),
      );
      Navigator.of(context).pop();
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        SnackBar(content: Text('Tablet vinculado a ${session.email}')),
      );
      return;
    }
    setState(() {
      _busy = false;
      _error = err;
    });
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<DeviceSession>();
    if (session.isLinked) {
      return AlertDialog(
        title: const Text('Conta do posto'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Este tablet envia os registros como ${session.email}.'),
            if (session.lastError != null) ...[
              const SizedBox(height: 12),
              Text(
                session.lastError!,
                style: const TextStyle(
                  color: JalapaoTheme.warn,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ],
        ),
        actions: [
          TextButton(
            key: const Key('posto_activation'),
            onPressed: () {
              Navigator.of(context).pop();
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const ActivationScreen()),
              );
            },
            child: const Text('ATIVAR COM CHAVE'),
          ),
          TextButton(
            onPressed: () async {
              await session.unlink();
              if (context.mounted) Navigator.of(context).pop();
            },
            child: const Text('DESVINCULAR'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('FECHAR'),
          ),
        ],
      );
    }
    return AlertDialog(
      title: const Text('Vincular conta do posto'),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Feito uma vez pela coordenação. Depois o tablet renova o acesso '
              'sozinho; o operador do turno não precisa da senha.',
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _email,
              keyboardType: TextInputType.emailAddress,
              autocorrect: false,
              decoration: const InputDecoration(labelText: 'E-mail da conta'),
            ),
            TextField(
              controller: _password,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Senha'),
              onSubmitted: (_) => _busy ? null : _link(session),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                style: const TextStyle(
                  color: JalapaoTheme.warn,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          key: const Key('posto_activation'),
          onPressed: _busy
              ? null
              : () {
                  Navigator.of(context).pop();
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const ActivationScreen()),
                  );
                },
          child: const Text('ATIVAR COM CHAVE'),
        ),
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: const Text('CANCELAR'),
        ),
        ElevatedButton(
          onPressed: _busy ? null : () => _link(session),
          child: Text(_busy ? 'ENTRANDO…' : 'VINCULAR'),
        ),
      ],
    );
  }
}

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/normative_capacity.dart';
import '../models/place.dart';
import '../providers/place_provider.dart';
import '../screens/menu_comanda_screen.dart';
import '../services/auth_service.dart';
import '../services/payments/entrance_charge_service.dart';
import '../services/payments/pay_api_client.dart';
import '../theme/jalapao_theme.dart';
import 'entrance_charge_sheet.dart';
import 'screen_header.dart';
import '../services/device_session.dart';

/// Venda disponível em qualquer tela de operação (fervedouro, contador e
/// reservas): bilhete de entrada e comanda/cardápio do catálogo.
///
/// Decisão do mantenedor (2026-12-14): os botões existem em todo local. A
/// cobrança por local continua opt-in (D5, `payments_mode` default `off`),
/// mas ligá-la fica a um toque do gestor logado, no próprio tablet. Áreas
/// geridas pelo Naturatins seguem bloqueadas (Dec. 099/2026).
enum SalesBlock { none, naturatins, paymentsOff }

/// Por que o bilhete não pode ser vendido agora neste local.
SalesBlock ticketSaleBlock(
  Place place, {
  Iterable<NormativeCapacity>? normativeEntries,
}) {
  if (EntranceChargeService.isNaturatinsManaged(
    place,
    normativeEntries: normativeEntries,
  )) {
    return SalesBlock.naturatins;
  }
  final mode = place.paymentsMode;
  if (mode != 'external' && mode != 'mp_link') return SalesBlock.paymentsOff;
  return SalesBlock.none;
}

/// Botões de venda para a barra de ações de qualquer tela de operação.
class SalesActionButtons extends StatelessWidget {
  final Place place;

  /// Visitantes do grupo que motivou a venda (1 na venda avulsa).
  final int paxQty;

  /// Telas que já têm o botão de comanda próprio passam `false`.
  final bool showComanda;

  const SalesActionButtons({
    super.key,
    required this.place,
    this.paxQty = 1,
    this.showComanda = true,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        HeaderActionButton(
          key: const Key('sales_sell_ticket'),
          onPressed: () => sellTicket(context, place, paxQty: paxQty),
          icon: Icons.confirmation_number_outlined,
          label: 'Bilhete',
          color: JalapaoTheme.primaryDeep,
          tooltip: 'Vender bilhete',
        ),
        if (showComanda)
          HeaderActionButton(
            key: const Key('sales_comanda'),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) =>
                    MenuComandaScreen(placeId: place.id, placeName: place.name),
              ),
            ),
            icon: Icons.restaurant_menu,
            label: 'Comanda',
            color: JalapaoTheme.secondaryDeep,
            tooltip: 'Comanda / Cardápio',
          ),
      ],
    );
  }
}

/// Abre a venda de bilhete do [place]. Com a cobrança desligada, oferece ao
/// gestor logado ligá-la (modo `external`: dinheiro/PIX próprio, sem conta
/// Mercado Pago); operador sem login vê o motivo e como resolver.
Future<void> sellTicket(
  BuildContext context,
  Place place, {
  int paxQty = 1,
}) async {
  final pp = context.read<PlaceProvider>();
  final block = ticketSaleBlock(
    place,
    normativeEntries: pp.normativeCapacities,
  );
  if (block == SalesBlock.naturatins) {
    _snack(
      context,
      'Venda de bilhete bloqueada: área gerida pelo Naturatins '
      '(Dec. 099/2026).',
    );
    return;
  }
  if (block == SalesBlock.paymentsOff) {
    final enabled = await _offerEnablePayments(context, place);
    if (!enabled || !context.mounted) return;
  }
  if (!context.mounted) return;
  await showEntranceChargeSheet(
    context,
    service: EntranceChargeService(
      api: PayApiClient(),
      pb: DeviceSession.client(),
    ),
    placeId: place.id,
    placeName: place.name,
    paxQty: paxQty < 1 ? 1 : paxQty,
  );
}

Future<bool> _offerEnablePayments(BuildContext context, Place place) async {
  final auth = context.read<AuthService>();
  final pp = context.read<PlaceProvider>();
  if (!auth.isLoggedIn) {
    await showDialog<void>(
      context: context,
      // barrierLabel explícito: sem ele o showDialog busca
      // MaterialLocalizations no contexto do cabeçalho, indisponível nesta
      // árvore (null-check em produção — mesmo padrão do resto do app).
      barrierLabel: 'Fechar',
      builder: (ctx) => AlertDialog(
        title: const Text('Cobrança desligada neste local'),
        content: Text(
          'A venda de bilhetes em "${place.name}" ainda não foi ligada.\n\n'
          'Peça ao gestor para entrar no Painel do Gestor (ícone de escudo) '
          'e tocar em "Vender bilhete" para ligar a cobrança.',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('ENTENDI'),
          ),
        ],
      ),
    );
    return false;
  }

  final confirmed = await showDialog<bool>(
    context: context,
    barrierLabel: 'Cancelar',
    builder: (ctx) => AlertDialog(
      title: const Text('Ligar cobrança neste local?'),
      content: Text(
        '"${place.name}" passa a vender bilhetes e consumo pelo app, com '
        'recebimento próprio (dinheiro ou PIX do local, sem taxa).\n\n'
        'Os preços vêm do Catálogo (Painel do Gestor). A cobrança nunca é '
        'condição de entrada e pode ser desligada depois.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx, false),
          child: const Text('CANCELAR'),
        ),
        FilledButton(
          key: const Key('sales_enable_payments'),
          onPressed: () => Navigator.pop(ctx, true),
          child: const Text('LIGAR COBRANÇA'),
        ),
      ],
    ),
  );
  if (confirmed != true) return false;

  try {
    // Sessão do gestor (não o cliente anônimo do sync): a mudança fica
    // atribuída a quem ligou.
    await auth.pb
        .collection('places')
        .update(place.id, body: {'payments_mode': 'external'});
    await pp.applyPaymentsMode(place.id, 'external');
    return true;
  } catch (e) {
    if (context.mounted) {
      _snack(
        context,
        'Não foi possível ligar a cobrança agora (sem conexão?). '
        'Tente de novo com internet.',
      );
    }
    return false;
  }
}

void _snack(BuildContext context, String message) {
  ScaffoldMessenger.maybeOf(context)
      ?.showSnackBar(SnackBar(content: Text(message)));
}

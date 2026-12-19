/// Rótulos e formatação da UI do folio (operador, tablet).
///
/// Funções puras, sem widget: moeda em centavos (nunca `double` de
/// dinheiro), nomes operacionais em português e tradução dos conflitos
/// nomeados da spec (`docs/contracts/folio.md` §6) para a frase que o
/// operador entende em campo. O código do conflito continua visível no
/// fim da frase — é ele que vai para o suporte/issue.
library;

import '../models/folio.dart';
import '../models/menu_item.dart';
import '../models/payment.dart';

/// `R$ 1.234,56` a partir de centavos. Negativo: `-R$ 10,00`.
String formatBrlCents(int cents) {
  final negative = cents < 0;
  final abs = cents.abs();
  final reais = (abs ~/ 100).toString();
  final centavos = (abs % 100).toString().padLeft(2, '0');
  final buffer = StringBuffer();
  for (var i = 0; i < reais.length; i++) {
    if (i > 0 && (reais.length - i) % 3 == 0) buffer.write('.');
    buffer.write(reais[i]);
  }
  return '${negative ? '-' : ''}R\$ $buffer,$centavos';
}

/// Lê valor digitado pelo operador (`45`, `45,90`, `45.90`,
/// `R$ 1.234,56`) para centavos. `null` = não é valor válido.
/// Zero é válido (item incluso no pacote, spec §3).
int? parseBrlCents(String raw) {
  var text = raw.trim().replaceAll('R\$', '').replaceAll(' ', '');
  if (text.isEmpty) return null;
  if (text.startsWith('-')) return null;
  if (text.contains(',')) {
    // Vírgula decimal: pontos são separador de milhar.
    text = text.replaceAll('.', '').replaceAll(',', '.');
  }
  final parts = text.split('.');
  if (parts.length > 2) return null;
  final reais = int.tryParse(parts[0].isEmpty ? '0' : parts[0]);
  if (reais == null) return null;
  var centavos = 0;
  if (parts.length == 2) {
    if (parts[1].isEmpty || parts[1].length > 2) return null;
    centavos = int.tryParse(parts[1].padRight(2, '0')) ?? -1;
    if (centavos < 0) return null;
  }
  return reais * 100 + centavos;
}

String chargeKindLabel(ChargeKind kind) => switch (kind) {
  ChargeKind.dinner => 'Jantar',
  ChargeKind.lunch => 'Almoço',
  ChargeKind.breakfast => 'Café da manhã',
  ChargeKind.lodging => 'Diária',
  ChargeKind.service => 'Serviço',
  ChargeKind.product => 'Produto',
  ChargeKind.fee => 'Taxa',
};

String mealServiceLabel(MealService service) => switch (service) {
  MealService.dinner => 'Jantar',
  MealService.lunch => 'Almoço',
  MealService.breakfast => 'Café da manhã',
};

String folioStateLabel(FolioState state) => switch (state) {
  FolioState.open => 'Aberta',
  FolioState.settled => 'Acertada',
  FolioState.closedUnpaid => 'Fechada sem acerto',
  FolioState.transferred => 'Transferida p/ agência',
};

String mealOrderStateLabel(MealOrderState state) => switch (state) {
  MealOrderState.placed => 'Pedido',
  MealOrderState.confirmed => 'Confirmado',
  MealOrderState.cancelled => 'Cancelado',
  MealOrderState.fulfilled => 'Servido',
};

String chargeSourceLabel(ChargeSource source) => switch (source) {
  ChargeSource.appTablet => 'Tablet',
  ChargeSource.kitchen => 'Cozinha',
};

/// Nome exibido da conta: código da estadia (`G-###`, tribunal
/// 2026-12-18 — sem ele as estadias sem conta são indistinguíveis),
/// rótulo gerado da estadia ou conta de agência. Nunca nome de
/// hóspede (spec §1.1/§2): [stayCode] só chega aqui já normalizado
/// como código efêmero, nunca como nome digitado.
String folioDisplayName(GuestFolio folio, {String? stayCode}) {
  if (folio.kind == FolioKind.agency) {
    return 'Agência ${folio.agencyRef ?? ''} · ${folio.period ?? ''}'.trim();
  }
  final code = stayCode?.trim();
  if (code != null && code.isNotEmpty) return code;
  return folio.roomLabel ?? 'Conta da estadia';
}

/// Texto de entrada monetária (`50,00`) a partir de centavos — o
/// pré-preenchimento do cardápio continua editável pelo operador.
String brlInputText(int cents) =>
    (cents / 100).toStringAsFixed(2).replaceAll('.', ',');

String _normalizeMenuText(String value) {
  const accents = {
    'á': 'a',
    'à': 'a',
    'â': 'a',
    'ã': 'a',
    'é': 'e',
    'ê': 'e',
    'í': 'i',
    'ó': 'o',
    'ô': 'o',
    'õ': 'o',
    'ú': 'u',
    'ç': 'c',
  };
  final lower = value.trim().toLowerCase();
  return lower.split('').map((c) => accents[c] ?? c).join();
}

/// Item do cardápio que corresponde ao rótulo do lançamento/serviço
/// (ex.: tipo `Jantar` → item `Jantar` de R\$ 50 do cardápio).
/// Só itens disponíveis com preço; nome exato vence, depois nome que
/// começa/contém o rótulo, depois categoria igual. `null` = sem
/// correspondência honesta — o operador digita o valor.
MenuItem? menuItemForLabel(List<MenuItem> items, String label) {
  final wanted = _normalizeMenuText(label);
  if (wanted.isEmpty) return null;
  final candidates =
      items.where((item) => item.isAvailable && item.priceCents > 0).toList()
        ..sort((a, b) => a.sortOrder.compareTo(b.sortOrder));
  for (final item in candidates) {
    if (_normalizeMenuText(item.name) == wanted) return item;
  }
  for (final item in candidates) {
    final name = _normalizeMenuText(item.name);
    if (name.startsWith(wanted) || name.contains(wanted)) return item;
  }
  for (final item in candidates) {
    if (_normalizeMenuText(item.category) == wanted) return item;
  }
  return null;
}

/// Frase de campo para cada conflito nomeado da spec §6.
String folioConflictMessage(FolioConflict conflict) {
  final base = switch (conflict.code) {
    'STAY_NOT_IN_HOUSE' =>
      'Esta estadia não está mais no local. Confira a lista de contas '
          'antes de lançar.',
    'FOLIO_NOT_OPEN' => 'Esta conta já foi encerrada e não aceita lançamentos.',
    'FOLIO_NOT_FOUND' =>
      'Conta não encontrada neste tablet. Sincronize e tente de novo.',
    'FOLIO_ALREADY_OPEN' =>
      'Já existe uma conta aberta para esta estadia/agência.',
    'FOLIO_BALANCE_UNSETTLED' =>
      'A conta ainda tem saldo. Acerte, transfira p/ agência ou feche '
          'sem acerto informando o motivo.',
    'CREDIT_LIMIT_EXCEEDED' =>
      'O lançamento passa do limite de crédito desta conta.',
    'SUBFOLIO_NOT_FOUND' => 'Subconta não existe nesta conta.',
    'SUBFOLIO_HAS_CHARGES' => 'Subconta com lançamentos não pode ser removida.',
    'CHARGE_NOT_FOUND' => 'Lançamento não encontrado neste tablet.',
    'CHARGE_NOT_POSTED' => 'Este lançamento já foi estornado.',
    'CHARGE_AMOUNT_MISMATCH' => 'Quantidade ou valor fora do permitido.',
    'CHARGE_DATE_INVALID' => 'Data do consumo inválida (no máximo amanhã).',
    'VOID_EXCEEDS_AUTHORITY' =>
      'Estorno acima do limite do operador. Peça ao gestor para entrar '
          'neste tablet e estornar.',
    'FORBIDDEN_ROLE' => 'Esta ação exige gestor ou coordenador neste tablet.',
    'FORBIDDEN_PLACE' => 'Este tablet não está vinculado a este local.',
    'AGENCY_FOLIO_REQUIRED' =>
      'Destino precisa ser uma conta de agência aberta deste local.',
    'TRANSFER_SCOPE_MISMATCH' => 'A conta de agência é de outro local.',
    'ORDER_PENDING' =>
      'Há pedido de refeição aberto nesta conta. A cozinha precisa '
          'servir ou cancelar antes de transferir.',
    'ORDER_CUTOFF_PASSED' =>
      'O horário limite de encomenda já passou para este serviço. '
          'Combine direto com a cozinha.',
    'ORDER_COVERS_EXCEEDED' =>
      'Quantidade de pratos acima do tamanho do grupo.',
    'ORDER_NOT_FOUND' => 'Pedido não encontrado neste tablet.',
    'ORDER_NOT_PLACED' => 'Este pedido não está mais aguardando confirmação.',
    'ORDER_NOT_CONFIRMED' => 'Confirme o pedido antes de servir.',
    'ORDER_ALREADY_FULFILLED' =>
      'Pedido já servido. Para corrigir, estorne o lançamento no extrato.',
    'ORDER_CANCEL_REASON_REQUIRED' => 'Informe o motivo do cancelamento.',
    'ORDER_SERVICE_INVALID' => 'Pedido inválido. Confira pratos e serviço.',
    _ => 'Não foi possível concluir. Tente de novo.',
  };
  return '$base (${conflict.code})';
}

/// Rótulo do método de acerto (`pm_*` do catálogo, inc. 4). Método fora
/// do catálogo local mostra o próprio ref — nunca inventa nome.
String paymentMethodLabel(String methodRef) {
  for (final method in defaultPaymentMethods) {
    if (method.methodRef == methodRef) return method.label;
  }
  return methodRef;
}

/// Estado da parcela do acerto em linguagem de campo. `authorized`
/// pendente não abate o saldo (§5) — o rótulo diz isso.
String paymentStateLabel(PaymentState state) => switch (state) {
  PaymentState.settled => 'Acertado',
  PaymentState.authorized => 'Pendente de confirmação — não abate o saldo',
  PaymentState.refunded => 'Estornado',
  PaymentState.voided => 'Cancelado',
};

/// Frase de campo para conflito de pagamento do acerto (inc. 4).
String paymentConflictMessage(PaymentConflict conflict) {
  final base = switch (conflict.code) {
    'PAYMENT_EXCEEDS_BALANCE' =>
      'O valor passa do saldo da conta. Confira o saldo e o valor '
          'recebido antes de registrar.',
    'PAYMENT_AMOUNT_INVALID' => 'Informe um valor de acerto maior que zero.',
    'PAYMENT_NOT_FOUND' =>
      'Parcela não encontrada neste tablet. Sincronize e tente de novo.',
    'PAYMENT_INVALID_STATE' =>
      'Esta parcela já mudou de estado. Confira o extrato da conta.',
    'PAYMENT_NOT_SETTLED' =>
      'Só parcela acertada pode ser estornada. Confira o extrato.',
    'METHOD_NOT_FOUND' || 'METHOD_INACTIVE' || 'METHOD_SCOPE_MISMATCH' =>
      'Este método de pagamento não está ativo para este local.',
    'METHOD_CHANNEL_MISMATCH' =>
      'Este método não vale para o tipo desta conta (agência liquida '
          'no canal de agência).',
    'METHOD_REQUIRES_AUTHORIZE' =>
      'Este método é faturado: ele entra como pendente e só abate o '
          'saldo quando confirmado.',
    _ => 'Não foi possível registrar o acerto. Tente de novo.',
  };
  return '$base (${conflict.code})';
}

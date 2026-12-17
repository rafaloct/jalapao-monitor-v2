import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../models/manual_adjustment_event.dart';
import '../theme/jalapao_theme.dart';
import '../utils/people_text.dart';
import 'field_status_widgets.dart';

/// Resultado validado do diálogo de ajuste manual auditável (AUD-3).
class ManualAdjustmentSubmission {
  const ManualAdjustmentSubmission({
    required this.adjustmentType,
    required this.newValue,
    required this.reasonCategory,
    required this.reason,
  });

  final String adjustmentType;
  final int newValue;
  final String reasonCategory;
  final String reason;
}

/// Diálogo auditável para ajustes manuais de capacidade ou recontagem física.
///
/// Regras (AUD-3 — Dec. 099/2026 art. 4º, P.Ú. + baseline limpo de IA):
/// - Exige seleção de motivo obrigatório (categoria estruturada + justificativa ≥ 5 chars).
/// - Exibe valor anterior, novo valor, delta e identificador do ator.
/// - Botão de confirmação permanece desabilitado enquanto valor não mudar ou motivo for inválido.
Future<ManualAdjustmentSubmission?> showManualAdjustmentDialog({
  required BuildContext context,
  required String placeName,
  required String actorId,
  required int currentOccupancy,
  required int currentCapacity,
  required bool allowCapacityAdjustment,
  String initialType = ManualAdjustmentType.capacityOverride,
}) {
  String activeType = allowCapacityAdjustment
      ? initialType
      : ManualAdjustmentType.occupancyRecount;
  int targetCapacity = currentCapacity < 1 ? 1 : currentCapacity;
  int targetOccupancy = currentOccupancy < 0 ? 0 : currentOccupancy;
  String? selectedCategory;
  String customDetail = '';

  String buildEffectiveReason() {
    if (selectedCategory == null) return '';
    final detail = customDetail.trim();
    if (selectedCategory == ManualAdjustmentReasonCategory.other) {
      return detail;
    }
    final preset = ManualAdjustmentReasonCategory.defaultReasonFor(
      selectedCategory!,
    );
    if (detail.isEmpty) return preset;
    return '$preset — $detail';
  }

  return showDialog<ManualAdjustmentSubmission>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDialogState) {
        final isCapacityMode =
            activeType == ManualAdjustmentType.capacityOverride;
        final currentVal = isCapacityMode ? currentCapacity : currentOccupancy;
        final targetVal = isCapacityMode ? targetCapacity : targetOccupancy;
        final minVal = isCapacityMode ? 1 : 0;
        final delta = targetVal - currentVal;
        final effectiveReason = buildEffectiveReason();
        final isReasonValid =
            selectedCategory != null &&
            effectiveReason.trim().length >=
                ManualAdjustmentEvent.minReasonLength;
        final canSubmit = delta != 0 && isReasonValid;

        return Dialog(
          backgroundColor: JalapaoTheme.background,
          insetPadding: EdgeInsets.fromLTRB(
            24,
            20,
            24,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.gavel_outlined,
                        color: JalapaoTheme.secondaryDeep,
                        size: 24,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'AJUSTE MANUAL AUDITÁVEL',
                          style: Theme.of(context).textTheme.titleLarge
                              ?.copyWith(
                                color: JalapaoTheme.secondaryDeep,
                                fontWeight: FontWeight.w700,
                              ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  StatusPill(
                    icon: Icons.lock_outline,
                    label: 'Evento imutável · Dec. 099/2026 · $actorId',
                    color: JalapaoTheme.secondaryDeep,
                  ),
                  const SizedBox(height: 14),
                  if (allowCapacityAdjustment) ...[
                    Row(
                      children: [
                        Expanded(
                          child: _ModeTabButton(
                            label: 'Limite ($currentCapacity)',
                            selected: isCapacityMode,
                            onTap: () => setDialogState(
                              () => activeType =
                                  ManualAdjustmentType.capacityOverride,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _ModeTabButton(
                            label: 'Recontagem ($currentOccupancy)',
                            selected: !isCapacityMode,
                            onTap: () => setDialogState(
                              () => activeType =
                                  ManualAdjustmentType.occupancyRecount,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                  ],
                  // Seletor numérico com alto contraste
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: JalapaoTheme.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: JalapaoTheme.outline,
                        width: 1.5,
                      ),
                    ),
                    child: Column(
                      children: [
                        Text(
                          isCapacityMode
                              ? 'Capacidade simultânea — $placeName'
                              : 'Recontagem física no local — $placeName',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: JalapaoTheme.textMuted,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            IconButton(
                              tooltip: 'Diminuir',
                              onPressed: targetVal > minVal
                                  ? () {
                                      HapticFeedback.selectionClick();
                                      setDialogState(() {
                                        if (isCapacityMode) {
                                          targetCapacity--;
                                        } else {
                                          targetOccupancy--;
                                        }
                                      });
                                    }
                                  : null,
                              icon: const Icon(Icons.remove_circle_outline),
                              color: JalapaoTheme.secondaryDeep,
                              iconSize: 40,
                            ),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 20,
                              ),
                              child: Column(
                                children: [
                                  Text(
                                    '$targetVal',
                                    style: const TextStyle(
                                      fontSize: 44,
                                      fontWeight: FontWeight.w700,
                                      color: JalapaoTheme.textPrimary,
                                      fontFeatures: JalapaoTheme.tabularFigures,
                                    ),
                                  ),
                                  Text(
                                    delta == 0
                                        ? 'Sem alteração (atual: $currentVal)'
                                        : 'Atual: $currentVal · Delta: ${delta > 0 ? '+$delta' : '$delta'}',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: delta == 0
                                          ? JalapaoTheme.textMuted
                                          : JalapaoTheme.primaryDeep,
                                      fontFeatures: JalapaoTheme.tabularFigures,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              tooltip: 'Aumentar',
                              onPressed: () {
                                HapticFeedback.selectionClick();
                                setDialogState(() {
                                  if (isCapacityMode) {
                                    targetCapacity++;
                                  } else {
                                    targetOccupancy++;
                                  }
                                });
                              },
                              icon: const Icon(Icons.add_circle_outline),
                              color: JalapaoTheme.secondaryDeep,
                              iconSize: 40,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'MOTIVO OBRIGATÓRIO *',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.8,
                      color: JalapaoTheme.primaryDeep,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final opt in ManualAdjustmentReasonCategory.options)
                        ChoiceChip(
                          label: Text(
                            opt.label,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: selectedCategory == opt.code
                                  ? JalapaoTheme.onPrimary
                                  : JalapaoTheme.textPrimary,
                            ),
                          ),
                          selected: selectedCategory == opt.code,
                          selectedColor: JalapaoTheme.secondaryDeep,
                          backgroundColor: JalapaoTheme.surface,
                          side: BorderSide(
                            color: selectedCategory == opt.code
                                ? JalapaoTheme.secondaryDeep
                                : JalapaoTheme.outline,
                          ),
                          onSelected: (_) => setDialogState(() {
                            selectedCategory = opt.code;
                          }),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    decoration: InputDecoration(
                      labelText:
                          selectedCategory ==
                              ManualAdjustmentReasonCategory.other
                          ? 'Descreva o motivo (obrigatório, mín. 5 caracteres) *'
                          : 'Detalhe complementar (opcional)',
                      hintText:
                          'Ex.: 2 pessoas saíram sem baixa na guarita às 10h15',
                    ),
                    maxLines: 2,
                    onChanged: (v) => setDialogState(() => customDetail = v),
                  ),
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.pop(ctx),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                            side: const BorderSide(
                              color: JalapaoTheme.outline,
                              width: 1.5,
                            ),
                            foregroundColor: JalapaoTheme.textMuted,
                          ),
                          child: const Text('CANCELAR'),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        flex: 2,
                        child: ElevatedButton(
                          onPressed: canSubmit
                              ? () {
                                  HapticFeedback.mediumImpact();
                                  Navigator.pop(
                                    ctx,
                                    ManualAdjustmentSubmission(
                                      adjustmentType: activeType,
                                      newValue: targetVal,
                                      reasonCategory: selectedCategory!,
                                      reason: effectiveReason.trim(),
                                    ),
                                  );
                                }
                              : null,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: JalapaoTheme.secondaryDeep,
                            minimumSize: const Size(JalapaoTheme.minTouch, 52),
                          ),
                          child: const Text('REGISTRAR AJUSTE'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
}

typedef QueueRemovalPreset = ({
  String id,
  String categoryCode,
  String label,
  String defaultReason,
  bool requiresText,
});

/// Motivos predefinidos para remoção/cancelamento auditado sem depender do
/// teclado do tablet (mantendo mapeamento estrito para o enum de 6 categorias
/// já existente no PocketBase).
const List<QueueRemovalPreset> queueRemovalPresets = [
  (
    id: 'desistiu',
    categoryCode: ManualAdjustmentReasonCategory.other,
    label: 'Grupo desistiu',
    defaultReason: 'Grupo desistiu da espera antes de entrar',
    requiresText: false,
  ),
  (
    id: 'duplicado',
    categoryCode: ManualAdjustmentReasonCategory.duplicateEntry,
    label: 'Registro duplicado',
    defaultReason: 'Correção de lançamento duplicado no tablet',
    requiresText: false,
  ),
  (
    id: 'lancamento_errado',
    categoryCode: ManualAdjustmentReasonCategory.duplicateEntry,
    label: 'Lançamento errado / teste',
    defaultReason: 'Lançamento incorreto ou registro de teste removido',
    requiresText: false,
  ),
  (
    id: 'saida_sem_registro',
    categoryCode: ManualAdjustmentReasonCategory.missedExit,
    label: 'Saída sem registro',
    defaultReason: 'Grupo saiu sem registro prévio no tablet',
    requiresText: false,
  ),
  (
    id: 'determinacao_fiscal',
    categoryCode: ManualAdjustmentReasonCategory.enforcementOrder,
    label: 'Determinação fiscal',
    defaultReason: 'Ajuste por determinação de fiscalização (Dec. 099/2026)',
    requiresText: false,
  ),
  (
    id: 'outro',
    categoryCode: ManualAdjustmentReasonCategory.other,
    label: 'Outro motivo',
    defaultReason: '',
    requiresText: true,
  ),
];

/// Diálogo rápido com motivo obrigatório para remoção manual de grupo da fila.
Future<({String reasonCategory, String reason})?> showQueueRemovalReasonDialog({
  required BuildContext context,
  required String groupCode,
  required int paxQty,
  required String actorId,
  String? title,
}) {
  QueueRemovalPreset? selectedPreset;
  String customDetail = '';
  bool showOptionalNote = false;

  String buildReason() {
    final preset = selectedPreset;
    if (preset == null) return '';
    final detail = customDetail.trim();
    if (preset.requiresText) {
      return detail;
    }
    return detail.isEmpty
        ? preset.defaultReason
        : '${preset.defaultReason} — $detail';
  }

  return showDialog<({String reasonCategory, String reason})>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDialogState) {
        final effectiveReason = buildReason();
        final preset = selectedPreset;
        final canConfirm =
            preset != null &&
            effectiveReason.trim().length >=
                ManualAdjustmentEvent.minReasonLength;
        final showTextField =
            preset != null && (preset.requiresText || showOptionalNote);

        return AlertDialog(
          backgroundColor: JalapaoTheme.background,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: const BorderSide(color: JalapaoTheme.outline, width: 1.5),
          ),
          title: Text(
            title ?? 'Remover $groupCode (${peopleCount(paxQty)}) da fila',
            style: const TextStyle(
              color: JalapaoTheme.danger,
              fontWeight: FontWeight.w700,
            ),
          ),
          content: SingleChildScrollView(
            child: SizedBox(
              width: 460,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  StatusPill(
                    icon: Icons.lock_outline,
                    label: 'Evento auditável imutável · $actorId',
                    color: JalapaoTheme.danger,
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final opt in queueRemovalPresets)
                        ChoiceChip(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 8,
                          ),
                          label: Text(
                            opt.label,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: preset?.id == opt.id
                                  ? JalapaoTheme.onPrimary
                                  : JalapaoTheme.textPrimary,
                            ),
                          ),
                          selected: preset?.id == opt.id,
                          selectedColor: JalapaoTheme.danger,
                          backgroundColor: JalapaoTheme.surface,
                          onSelected: (_) => setDialogState(() {
                            selectedPreset = opt;
                          }),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (preset != null &&
                      !preset.requiresText &&
                      !showOptionalNote)
                    TextButton.icon(
                      onPressed: () =>
                          setDialogState(() => showOptionalNote = true),
                      icon: const Icon(Icons.edit_note, size: 18),
                      label: const Text('Adicionar observação (opcional)'),
                    ),
                  if (showTextField)
                    TextField(
                      decoration: InputDecoration(
                        labelText: preset.requiresText
                            ? 'Descreva o motivo (obrigatório) *'
                            : 'Observação complementar (opcional)',
                        hintText: 'Ex.: Grupo desistiu da espera',
                      ),
                      onChanged: (v) => setDialogState(() => customDetail = v),
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text(
                'CANCELAR',
                style: TextStyle(color: JalapaoTheme.textMuted),
              ),
            ),
            ElevatedButton(
              onPressed: canConfirm
                  ? () => Navigator.pop(ctx, (
                      reasonCategory: preset.categoryCode,
                      reason: effectiveReason.trim(),
                    ))
                  : null,
              style: ElevatedButton.styleFrom(
                backgroundColor: JalapaoTheme.danger,
              ),
              child: const Text('CONFIRMAR REMOÇÃO'),
            ),
          ],
        );
      },
    ),
  );
}

class _ModeTabButton extends StatelessWidget {
  const _ModeTabButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: JalapaoTheme.minTouch,
      child: OutlinedButton(
        onPressed: onTap,
        style: OutlinedButton.styleFrom(
          backgroundColor: selected
              ? JalapaoTheme.secondaryDeep
              : JalapaoTheme.surface,
          foregroundColor: selected
              ? JalapaoTheme.onPrimary
              : JalapaoTheme.textPrimary,
          side: BorderSide(
            color: selected ? JalapaoTheme.secondaryDeep : JalapaoTheme.outline,
            width: 1.5,
          ),
        ),
        child: Text(
          label,
          style: const TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 13,
            fontFeatures: JalapaoTheme.tabularFigures,
          ),
        ),
      ),
    );
  }
}

# ADR 0004 — Ciclo de banho configurável no schema (`places.bath_cycle_minutes`)

- **Status:** `PROPOSTA` — especificação para aprovação do mantenedor antes de qualquer migration PocketBase, alteração Hive ou mudança no Hub (`AGENTS.md`, regra 2; `#215` / `#206` item 4).
- **Data:** 2026-12-17
- **Base de evidência:** `main` @ `a89bb28`
- **Issues vinculadas:** [#215](https://github.com/rafaloct/jalapao-monitor-v2/issues/215), [#206](https://github.com/rafaloct/jalapao-monitor-v2/issues/206) (item 4)
- **Documentos relacionados:** [`POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md), [`ACCESS_MATRIX_GAP_170.md`](../security/ACCESS_MATRIX_GAP_170.md), [`queue-notification.md`](../contracts/queue-notification.md)

---

## 1. Contexto observado (`main @ a89bb28`)

Hoje existem três representações desconectadas do ciclo de banho de um fervedouro:

1. **Tablet (`lib/providers/visit_provider.dart` e `lib/screens/dashboard_screen.dart`):** o operador ajusta o ritmo do dia em `_showCycleAdjustDialog`, persistindo apenas localmente no `_configBox` do aparelho (`bathTimeMinutes`, padrão `20`, faixa `1..120`; `photoBufferMinutes`, padrão `5`; `effectiveCycleMinutes = bathTimeMinutes + photoBufferMinutes`). O valor não sincroniza com o PocketBase nem com outro tablet ou com o Hub.
2. **Telão `/tv` (`hub/src/lib/tv-metrics.ts`):** `resolveFervedouroCycle()` calcula a mediana dos últimos `CYCLE_WINDOW = 10` ciclos plausíveis (`3–180` min) quando há pelo menos `CYCLE_MIN_SAMPLES = 3` amostras reais; abaixo disso usa a constante fixa `FERVEDOURO_CYCLE_MIN = 20`.
3. **Fila pública `/fila` (`hub/src/lib/queue-position.ts`):** `cycleFromSamples()` exige `CYCLE_MIN_VALID_SAMPLES = 3` amostras plausíveis (`3–180` min) e, quando insuficiente, usa a constante fixa `CYCLE_FALLBACK_MINUTES = 21`.

Consequências práticas:
- Quando um fervedouro adota ciclo operacional próprio (ex.: `15` min em dia de pico ou `30` min em atrativo menor) e ainda tem `< 3` saídas reais no dia, `/tv` e `/fila` exibem fallback fixo (`20` / `21` min) divergente do combinado no local.
- Em dois tablets no mesmo posto, a configuração ajustada em um aparelho não se propaga ao segundo.

---

## 2. Decisão proposta

Adicionar um campo opcional e anulável `bath_cycle_minutes` na collection `places` do PocketBase (e seu espelho no modelo `Place` do app Flutter), **exclusivamente** como referência/fallback operacional de ciclo de banho:

### 2.1 Contrato do campo em `places`

| Propriedade | Valor proposto |
|---|---|
| Nome no PocketBase | `bath_cycle_minutes` |
| Tipo | `number` (`onlyInt: true`, anulável) |
| Limites de validação | `min: 5`, `max: 120` (ou `null`) |
| Padrão / semântica | `null` na criação/registros legados; para `type == "fervedouro"`, ausência de valor resolve em `20` min; para outros tipos (`pousada`, `restaurante`, `barreira_controle` etc.), permanece `null` (sem ciclo de banho) |
| Quem pode editar | `coordenador` e `admin` (território); `gerente` apenas dentro do próprio `place` quando aplicável (sujeito às regras de `ACCESS_MATRIX` / `#170`) |

### 2.2 Invariante anti-tautologia (`#206`)

- `places.bath_cycle_minutes` **nunca** substitui amostras reais observadas quando há massa mínima:
  - Precedência no Hub (`/tv` e `/fila`):
    1. Mediana móvel real dos últimos ciclos concluídos (`entry_time → exit_time` em `visits`, mínimo 3 amostras plausíveis `3–180` min);
    2. `place.bath_cycle_minutes`, quando preenchido (`5..120`);
    3. Fallback global (`FERVEDOURO_CYCLE_MIN = 20` em `tv-metrics.ts` / `CYCLE_FALLBACK_MINUTES = 21` em `queue-position.ts`).
- Saídas estimadas/automáticas continuam **excluídas** do cálculo de média/mediana real (`#206`).
- O valor exibido via fallback deve manter sinalização transparente de que é referência configurada/operacional (equivalente a `cycleFromFallback: true`), nunca fingindo ser medição observada do dia.

### 2.3 Compatibilidade retroativa no App (Hive + Sync)

- No modelo `Place` (`lib/models/place.dart`), o novo campo deve ser **nullable** no próximo índice Hive livre (`@HiveField(18)` `int? bathCycleMinutes`), preservando adaptadores existentes para registros gravados em campo sem o campo (que leem `null`, sem quebrar tablets antigos).
- Ao sincronizar `toJson()`, seguir a mesma salvaguarda já usada em `paymentsMode` (`lib/models/place.dart`): só enviar `bath_cycle_minutes` quando o aparelho possuir valor definido pelo gestor, evitando sobrescrever com `null` uma configuração feita no servidor/Painel.
- O ajuste rápido local do operador no turno (`VisitProvider.saveBathCycle` no `DashboardScreen`) continua válido para o ritmo imediato do posto e pode inicializar seu padrão a partir de `place.bathCycleMinutes ?? 20`.

---

## 3. Alternativas consideradas

1. **Manter constantes fixas no código (`20` / `21` min) e configuração somente local no `_configBox`:**
   - Rejeitada para o médio prazo porque impede o gestor/coordenador de refletir no `/tv` e no `/fila` a regra real de cada fervedouro antes de completar 3 saídas no dia.
2. **Armazenar o ciclo apenas em `normative_capacities`:**
   - Parcialmente complementar, mas misturaria limite normativo ambiental/licença com ajuste operacional sazonal do atrativo; manter o atributo opcional em `places` permite gestão por atrativo sem exigir publicação de tabela normativa a cada ajuste operacional.

---

## 4. Consequências e plano de execução (somente após aprovação)

1. **Gate humano:** esta ADR precisa de aprovação explícita do mantenedor apontando o commit/versão revisado (`AGENTS.md`). **Nenhuma migration foi criada ou aplicada neste PR.**
2. **Sequência sugerida após aprovação:**
   - Migration idempotente em `ops/pocketbase/pb_migrations/` adicionando `bath_cycle_minutes` (`number`, `onlyInt: true`, `min: 5`, `max: 120`, `required: false`) em `places` + atualização de [`POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md).
   - Atualização de `hub/src/lib/types.ts`, `hub/src/lib/tv-metrics.ts` (`resolveFervedouroCycle`) e `hub/src/lib/queue-position.ts` (`cycleFromSamples`) com testes unitários cobrindo a precedência `(mediana real ≥ 3) > place.bath_cycle_minutes > fallback fixo` e `null` seguro para não-fervedouros.
   - Atualização de `lib/models/place.dart` (`@HiveField(18) int? bathCycleMinutes`, adapter compatível com registros antigos) e inicialização no `VisitProvider`, validada com testes unitários de serialização e compatibilidade offline.

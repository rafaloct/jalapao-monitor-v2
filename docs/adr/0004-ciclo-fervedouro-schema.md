# ADR 0004 — Ciclo de banho configurável no schema (`places.bath_cycle_minutes`)

- **Status:** `ACEITA COM EMENDAS` — aprovada pelo mantenedor Rafael em
  2026-12-18 23:05 (America/Sao_Paulo), decisão registrada na
  [#325](https://github.com/rafaloct/jalapao-monitor-v2/issues/325#issuecomment-7858997181):
  **1 SIM, 2 SIM, 3 NÃO, 4 SIM** (detalhe na seção 2). Implementação
  destravada nas issues filhas; produção continua gate expresso de Rafael.
- **Data:** 2026-12-17 (proposta); aprovação com emendas em 2026-12-18
- **Base de evidência:** `main` @ `a89bb28`
- **Issues vinculadas:** [#325](https://github.com/rafaloct/jalapao-monitor-v2/issues/325) (decisão),
  [#369](https://github.com/rafaloct/jalapao-monitor-v2/issues/369) (este registro),
  [#370](https://github.com/rafaloct/jalapao-monitor-v2/issues/370) (migration/regras),
  [#371](https://github.com/rafaloct/jalapao-monitor-v2/issues/371) (Hub),
  [#372](https://github.com/rafaloct/jalapao-monitor-v2/issues/372) (app),
  [#215](https://github.com/rafaloct/jalapao-monitor-v2/issues/215), [#206](https://github.com/rafaloct/jalapao-monitor-v2/issues/206) (item 4)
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

## 2. Decisão aprovada (com emendas do mantenedor)

Emendas aprovadas em 2026-12-18 (ver status no topo):

1. **Piso 10, faixa 10–120** para `places.bath_cycle_minutes` — SIM
   (a proposta original era `5..120`).
2. **`gerente` edita o próprio local**, com log de alteração e escrita
   escopada — SIM.
3. **Buffer de foto no servidor agora:** NÃO — `photoBufferMinutes`
   permanece local no tablet; nenhum campo de buffer entra no schema.
4. **Fallback unificado em 20 minutos** no telão e na fila — SIM
   (a fila pública sai dos atuais `21` para `20`).

Adicionar um campo opcional e anulável `bath_cycle_minutes` na collection `places` do PocketBase (e seu espelho no modelo `Place` do app Flutter), **exclusivamente** como referência/fallback operacional de ciclo de banho:

### 2.1 Contrato do campo em `places`

| Propriedade | Valor proposto |
|---|---|
| Nome no PocketBase | `bath_cycle_minutes` |
| Tipo | `number` (`onlyInt: true`, anulável) |
| Limites de validação | `min: 10`, `max: 120` (ou `null`) — piso 10 aprovado (emenda 1) |
| Padrão / semântica | `null` na criação/registros legados; para `type == "fervedouro"`, ausência de valor resolve em `20` min; para outros tipos (`pousada`, `restaurante`, `barreira_controle` etc.), permanece `null` (sem ciclo de banho) |
| Quem pode editar | `coordenador` e `admin` (território); `gerente` somente o próprio `place` e somente este campo quando aplicável, com log de alteração e escrita escopada (emenda 2) |

### 2.2 Invariante anti-tautologia (`#206`)

- `places.bath_cycle_minutes` **nunca** substitui amostras reais observadas quando há massa mínima:
  - Precedência no Hub (`/tv` e `/fila`):
    1. Mediana móvel real dos últimos ciclos concluídos (`entry_time → exit_time` em `visits`, mínimo 3 amostras plausíveis `3–180` min);
    2. `place.bath_cycle_minutes`, quando preenchido (`10..120`);
    3. Fallback global unificado em `20` min (emenda 4):
       `FERVEDOURO_CYCLE_MIN = 20` em `tv-metrics.ts` e
       `CYCLE_FALLBACK_MINUTES` de `21` → `20` em `queue-position.ts`.
- Saídas estimadas/automáticas continuam **excluídas** do cálculo de média/mediana real (`#206`).
- O valor exibido via fallback deve manter sinalização transparente de que é referência configurada/operacional (equivalente a `cycleFromFallback: true`), nunca fingindo ser medição observada do dia.

### 2.3 Compatibilidade retroativa no App (Hive + Sync)

- No modelo `Place` (`lib/models/place.dart`), o novo campo deve ser **nullable** no próximo índice Hive livre (`@HiveField(18)` `int? bathCycleMinutes`), preservando adaptadores existentes para registros gravados em campo sem o campo (que leem `null`, sem quebrar tablets antigos).
- Ao sincronizar `toJson()`, seguir a mesma salvaguarda já usada em `paymentsMode` (`lib/models/place.dart`): só enviar `bath_cycle_minutes` quando o aparelho possuir valor definido pelo gestor, evitando sobrescrever com `null` uma configuração feita no servidor/Painel.
- O ajuste rápido local do operador no turno (`VisitProvider.saveBathCycle` no `DashboardScreen`) continua válido para o ritmo imediato do posto e pode inicializar seu padrão a partir de `place.bathCycleMinutes ?? 20`.
- O buffer de foto (`photoBufferMinutes`) **não** entra no servidor
  (emenda 3): permanece configuração local do tablet, fora do schema e
  da precedência do Hub.

---

## 3. Alternativas consideradas

1. **Manter constantes fixas no código (`20` / `21` min) e configuração somente local no `_configBox`:**
   - Rejeitada para o médio prazo porque impede o gestor/coordenador de refletir no `/tv` e no `/fila` a regra real de cada fervedouro antes de completar 3 saídas no dia.
2. **Armazenar o ciclo apenas em `normative_capacities`:**
   - Parcialmente complementar, mas misturaria limite normativo ambiental/licença com ajuste operacional sazonal do atrativo; manter o atributo opcional em `places` permite gestão por atrativo sem exigir publicação de tabela normativa a cada ajuste operacional.

---

## 4. Consequências e plano de execução

1. **Gate humano cumprido:** aprovação com emendas registrada na #325 em
   2026-12-18 23:05 (America/Sao_Paulo). A #325 permanece aberta até
   implementação e validação com evidência. **Nenhuma migration foi
   criada ou aplicada neste PR** (registro documental, #369).
2. **Sequência de implementação (issues filhas):**
   - [#370](https://github.com/rafaloct/jalapao-monitor-v2/issues/370):
     migration idempotente em `ops/pocketbase/pb_migrations/` adicionando
     `bath_cycle_minutes` (`number`, `onlyInt: true`, `min: 10`,
     `max: 120`, `required: false`) em `places`, regras escopadas
     (coordenador/admin território; gerente só o próprio local e só este
     campo, com log de alteração) + atualização de
     [`POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md). Aplicar só em
     staging, com backup/health; produção é gate expresso de Rafael.
   - [#371](https://github.com/rafaloct/jalapao-monitor-v2/issues/371):
     atualização de `hub/src/lib/types.ts`, `hub/src/lib/tv-metrics.ts`
     (`resolveFervedouroCycle`) e `hub/src/lib/queue-position.ts`
     (`cycleFromSamples`, fallback `21` → `20`) com testes unitários
     cobrindo a precedência
     `(mediana real ≥ 3) > place.bath_cycle_minutes (10..120) > fallback 20`
     e `null` seguro para não-fervedouros.
   - [#372](https://github.com/rafaloct/jalapao-monitor-v2/issues/372):
     atualização de `lib/models/place.dart`
     (`@HiveField(18) int? bathCycleMinutes`, adapter compatível com
     registros antigos), sync sem sobrescrever o servidor com `null` e
     inicialização no `VisitProvider` (`bathCycleMinutes ?? 20`),
     validada com testes unitários de serialização e compatibilidade
     offline. Buffer de foto permanece local (emenda 3).

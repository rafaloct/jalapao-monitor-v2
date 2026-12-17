# Metodologia — Baseline temporal interpretável de ocupação

- **Status:** `PROPOSED` — recorte do epic [#12](https://github.com/rafaloct/jalapao-monitor-v2/issues/12) (tarefa 12.2 da [decomposição](./EPIC_DECOMPOSITION.md), Issue [#103](https://github.com/rafaloct/jalapao-monitor-v2/issues/103)).
- **Escopo:** definir a metodologia de cálculo, os horizontes, as métricas de erro e o **protocolo de validação em histórico** do **baseline temporal interpretável** de ocupação por atrativo — **sem implementar, treinar ou publicar modelo de ML**.
- **Pré-requisito obrigatório:** qualquer execução sobre dados reais exige aprovação prévia do gate de qualidade da Issue [#102](https://github.com/rafaloct/jalapao-monitor-v2/issues/102) (`docs/contracts/ai-data-gate.md`, `status = "PASS"`).
- **Referências cruzadas:**
  - [Spec de qualidade de dados](../contracts/data-quality.md) (#99)
  - [Política de Timezone](../TIMEZONE_POLICY.md) (faixas horárias e calendário civil em BRT = `America/Sao_Paulo`)
  - [Indicadores do empreendimento](../contracts/enterprise-indicators.md) (#117) e [indicadores ambientais](../contracts/environmental-indicators.md) (#94 — limite operacional ≠ capacidade ambiental)
  - [Matriz de Acesso](../security/ACCESS_MATRIX.md) (#13 — classe `pesquisa` / `operacional`, zero PII)

---

## 1. Objetivo e papel científico do baseline

Antes de avaliar modelos não-lineares como **Random Forest** ou **XGBoost** (referência metodológica citada na literatura do destino: **Bollenbach**), o projeto precisa de um **baseline determinístico, transparente e totalmente interpretável** que responda:

> *"Dado o calendário (dia da semana, feriado/temporada) e a hora do dia em Brasília (BRT), qual é a faixa esperada de ocupação e demanda horária neste atrativo — e quão bom é um modelo mais complexo em comparação a essa regra simples?"*

Regras de governança (`AGENTS.md`, Epic #12):
1. O baseline **não** substitui o registro de campo em tempo real e **não** gera decisão automática de fechamento/redirecionamento.
2. Previsão ou faixa histórica nunca é apresentada como se fosse medição atual.
3. Saídas estimadas/forçadas (`is_estimated = true`, `saida_nao_registrada`) e visitas excluídas por auditoria são removidas do cálculo de permanência e ocupação histórica para não introduzir circularidade.

---

## 2. Variáveis-alvo, granularidade e horizontes

### 2.1 Série temporal alvo (por `place_id`)

Todas as agregações operam em grade horária civil **BRT (`America/Sao_Paulo`)**, alinhada a `place_hour` de [`enterprise-indicators.md`](../contracts/enterprise-indicators.md) §2.1:

| Variável alvo | Definição determinística | Unidade |
|---|---|---|
| `occ_mean(place_id, h)` | Ocupação média instantânea de pessoas presentes no atrativo durante a hora civil `h` BRT | pessoas (`pax`) |
| `occ_p90(place_id, h)` | Percentil 90 da ocupação na hora `h` (sensível a picos de comboio) | pessoas (`pax`) |
| `arrivals_hour(place_id, h)` | Fluxo de entradas válidas registradas na hora `h` BRT | pessoas/hora |
| `occ_ratio(place_id, h)` | `occ_mean / operational_limit` **somente** quando `operational_limit > 0` existe (`null` caso contrário — nunca `0`) | razão `[0, ∞)` |

### 2.2 Horizontes de previsão avaliados

| Horizonte | Uso operacional / informativo previsto | Informação disponível no instante origem `t0` |
|---|---|---|
| **`H+1` (próxima 1 hora BRT)** | Apoio ao monitor e coordenação para preparo de fila/troca | Ocupação e entradas observadas até `t0` + perfil histórico do horário |
| **`H+3` (próximas 3 horas BRT)** | Planejamento de turno / alerta informativo de pico no mesmo dia | Ocupação recente em `t0` + curva intradiária restante do dia |
| **`D+1` (dia seguinte por faixa horária)** | Planejamento de escala de monitores e orientação pré-viagem | Apenas calendário futuro (dia da semana, feriado/temporada) e histórico fechado até `D` |

---

## 3. Formulação do baseline temporal interpretável

O baseline combina um **perfil sazonal-calendário** com um **ajuste autorregressivo simples de curto prazo** (para `H+1` e `H+3`), ambos explicáveis por tabela ou conta aritmética direta:

### 3.1 Componente de calendário (para `D+1` e base de `H+1`/`H+3`)

Para cada atrativo `p`, hora civil BRT `h ∈ [0..23]` e estrato de calendário `c`:
- **Estrato `c`:** `(day_of_week_brt, season_regime)`, onde `season_regime ∈ {alta_temporada_ou_feriado, fim_de_semana_comum, dia_util_comum}` definido em tabela explícita de calendário.
- **Estimativa central:** mediana (robusta a outliers de comboio) e média aparada das observações válidas nos últimos `W` dias operáveis daquele estrato (ex.: `W = 8` semanas equivalentes).
- **Fallback hierárquico explícito (com sinalização de granularidade):** se o estrato `(p, h, c)` tiver `< min_samples_cell` (ex.: `< 4` dias válidos), recua para `(p, h, fim_de_semana vs dia_util)` e registra `fallback_tier` no resultado — se ainda `< min_samples_cell`, retorna `insufficient_data` (nunca `0`).
- **Banda de incerteza explícita:** intervalo empírico `[q20, q80]` (ou `[q10, q90]`) calculado sobre os mesmos estratos históricos.

### 3.2 Ajuste de curto prazo para `H+1` e `H+3` (persistência amortecida do desvio do dia)

No mesmo dia operacional em curso, se o movimento até `t0` estiver sistematicamente acima ou abaixo do perfil histórico do horário (`delta(t0) = observado(t0) - perfil_calendario(p, h0, c)`), o baseline projeta:

```text
baseline(t0 + k) = max(0, perfil_calendario(p, h0 + k, c) + alpha_k * delta(t0))
```

onde `alpha_k ∈ [0, 1]` é um fator de decaimento fixo/calibrado apenas no conjunto de treino (ex.: `alpha_1 = 0.5`, `alpha_3 = 0.2`, e `alpha = 0` para `D+1`), refletindo que desvios locais dissipam ao longo do turno.

---

## 4. Protocolo de validação em histórico e comparabilidade (XGBoost / Random Forest)

Para garantir comparação científica justa entre este baseline e modelos futuros baseados em árvores (XGBoost / Random Forest, conforme referência **Bollenbach**), **ambos devem ser avaliados sob o mesmo protocolo rigoroso**:

### 4.1 Particionamento temporal sem vazamento (*Rolling-Origin Cross-Validation*)

1. **Proibido shuffle aleatório:** divisão estritamente cronológica em UTC/BRT — dados futuros nunca entram em média, mediana, imputação, seleção de `alpha_k` ou normalização do passado.
2. **Janela expansiva ou deslizante (*walk-forward*):**
   - Treino/calibração inicial: mínimo definido pelo gate `G-WIN-01` (≥ 60 dias civis BRT operáveis).
   - Passo de avaliação: blocos semanais consecutivos (ex.: 7 dias BRT por *fold*, com intervalo de segurança de pelo menos 24h entre `t0` e o histórico usado para evitar vazamento de visitas noturnas/abertas).
3. **Mesmos inputs permitidos:** qualquer candidato XGBoost/RF comparado ao baseline em `D+1` ou `H+1`/`H+3` só pode usar features disponíveis até `t0` (sem variáveis vazadas do fechamento do dia), sem PII e sem duração derivada de saídas estimadas.

### 4.2 Métricas oficiais de comparação (sobre horas operáveis do atrativo)

| Métrica | Fórmula / regra | Por que usar |
|---|---|---|
| **`MAE` (Mean Absolute Error)** | Média de `|y_real - y_pred|` em pessoas | Interpretável diretamente no posto (erro médio em número de visitantes) |
| **`RMSE`** | Raiz da média de `(y_real - y_pred)^2` | Penaliza erros grandes em dias de pico/comboio |
| **`sMAPE` / `MAPE` mascarado** | `sMAPE` em horas com movimento; **`MAPE` calculado apenas quando `y_real ≥ min_pax` (ex.: ≥ 5 pessoas)** | Evita divisão por zero ou explosão percentual em horas quase vazias |
| **Cobertura da banda (`PI coverage`)** | % de horas reais dentro do intervalo `[q20, q80]` (esperado ≈ 60%) | Mede honestidade da incerteza exibida |
| **Skill Score vs Baseline** | `1 - (MAE_modelo / MAE_baseline)` | Critério objetivo: um modelo complexo (XGBoost/RF) só justifica complexidade operacional se superar o baseline de forma consistente entre *folds* e atrativos |

---

## 5. Critérios de aceite e o que fica fora de escopo

- **Fora de escopo nesta proposta:** escrita de código Python/TypeScript de treino, escolha de biblioteca ou provedor (`D-IA1`), execução em dados reais e exibição ao turista.
- **Aceite documental:**
  - [x] Metodologia do baseline interpretável definida (granularidade horária BRT, estrato de calendário, ajuste `H+1`/`H+3` e bandas de incerteza).
  - [x] Protocolo de validação em histórico (*rolling-origin*, sem vazamento temporal, exclusão de estimados) especificado.
  - [x] Mesmas métricas (`MAE`, `MAPE`/`sMAPE`, cobertura) e splits definidos para comparação futura justa com Random Forest / XGBoost (Bollenbach), sem implementá-los.

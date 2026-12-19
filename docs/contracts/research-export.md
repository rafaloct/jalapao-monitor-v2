# Spec — export reprodutível e lineage para pesquisa

- **Status:** `PROPOSED` — recorte do epic
  [#11](https://github.com/rafaloct/jalapao-monitor-v2/issues/11) (tarefa 11.5
  da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#101](https://github.com/rafaloct/jalapao-monitor-v2/issues/101).
- **Escopo:** o **pacote de export de pesquisa** — visões exportáveis,
  parâmetros e filtros do pedido, escopo por papel, formato dos arquivos,
  `export_manifest` com hash e `schema_version`, e as regras de
  reprodutibilidade e lineage. Monitoramento turístico apenas —
  cartografia/DRP é domínio separado.
- **Depende de:** [`data-quality.md`](./data-quality.md) (11.3 — o manifesto
  carrega `spec_version`, `report_id` e `summary` do relatório da janela),
  [`data-dictionary.md`](./data-dictionary.md) (11.4 — visões, técnicas de
  transformação, `dict_version`, `k_min` e sal de pseudonimização), classes e
  papéis da matriz aprovada (ata na #13,
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §2–§4),
  política de retenção
  [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md)
  (`DRAFT` — M1/M4/M5), taxonomia [`events/README.md`](./events/README.md)
  (#97) e [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md).
- **Consumidores previstos:** `ai-data-gate.md` (12.1 — o gate de IA só
  libera baseline sobre export cujo manifesto comprove minimização e
  qualidade), `synthetic-dataset.md` (15.2 — o dataset sintético publica no
  mesmo formato para validar consumidores) e a implementação futura do
  endpoint de export na API v1 (bloqueada por scaffold — §14).
- **Convenção:** este documento **especifica** o artefato entregue; não
  implementa pipeline, endpoint nem storage. Exemplos usam identificadores
  **sintéticos**.

## 1. Princípios

1. **Reprodutível por desenho.** O export é função determinística de
   `(série de eventos/records do recorte, parâmetros do pedido, versões
   declaradas, sal de pseudonimização)`. Os mesmos insumos produzem o mesmo
   `dataset_hash` — o manifesto registra tudo que a reprodução exige.
2. **O manifesto é a prova do lineage.** Nenhum arquivo de dados circula sem
   `export_manifest` na raiz do pacote; um CSV solto não é export de
   pesquisa. Quem recebe o pacote consegue verificar integridade (hashes) e
   rastrear origem (recorte, versões, relatório de qualidade).
3. **Minimização é pré-condição, não opção.** O pacote contém somente o que
   o dicionário 11.4 entrega à visão `pesquisa`: nenhum campo `suprimir`,
   nenhum `pii` bruto, nenhum `pii`-adjacente sem minimização declarada +
   `pii_detector` limpo, nenhum campo `admin` — caso negativo **N4** da
   matriz (pesquisador nunca exporta PII operacional) e regra M1 da
   RETENTION.
4. **Qualidade declarada, `fail` bloqueia.** O manifesto carrega o
   `summary` do `data_quality_report` do recorte (§10): `overall=failing` ou
   `insufficient` **não emite** export — bloqueio explícito, nunca contorno
   (data-quality §4: "`fail` bloqueia consumo downstream").
5. **Tempo civil BRT, armazenamento UTC.** Filtros civis (`civil_dates`)
   convertem para UTC pela TIMEZONE_POLICY (meia-noite BRT = 03:00 UTC);
   datas de saída nas visões agregadas são dias civis `America/Sao_Paulo`.
6. **Pseudonimização por export.** A chave pseudônima deriva de sal gerado
   **por export**, guardado no backend — nunca no pacote; o manifesto
   registra só o fingerprint do sal (§9; data-dictionary §1 regra 2).
7. **Emitido é imutável.** Correções `*.corrected` e novos eventos mudam a
   série → nova geração = novo `export_id`/`dataset_hash`. Export nunca é
   editado, versionado por patch nem "atualizado in place".
8. **Export não é operacional.** O pacote é artefato de pesquisa: não
   reimporta para operação, não alimenta projeções `publico`, não substitui
   relatórios operacionais nem a exportação CSV operacional da matriz
   (linha `E(emp|ter)` `D:operacional+pii` — produto separado, §14).

## 2. Visões exportáveis

As visões são as declaradas no dicionário 11.4 §7.2 — este documento fixa
nome, arquivo, granularidade e versão própria de layout (`view_version`,
SemVer que muda quando a lista de colunas muda):

| Visão | Arquivo | Grão da linha | view_version | Conteúdo (fonte) |
|---|---|---|---|---|
| `research.flow_place_day` | `data/flow_place_day.csv` | `place_id` × dia civil BRT | `1.0.0` | pax totais/percentis, durações de espera/permanência, taxas de desistência e conclusão, ocupação por faixa — `visits`/`place_visits` (legado) e `queue_entry`/`visit` (canônico) |
| `research.origin` | `data/origin.csv` | origem × `place_id` × período | `1.0.0` | matriz origem×atrativo agregada — município quando célula ≥ `k_min`, UF/região abaixo (`origin_city` `generalizar`) |
| `research.reservation` | `data/reservation.csv` | `place_id` × período | `1.0.0` | taxa de no-show, antecedência, permanência — `reservations` sem `guest_name`/`contact_phone`/`notes` |
| `research.environment` | `data/environment.csv` | `indicator_ref` × `place_id` × vigência | `1.0.0` | `value`/`unit`/`value_kind`/`instrument`/`verification_status` — `environmental_observation` × catálogo |
| `research.limits` | `data/limits.csv` | `limit_id` | `1.0.0` | limites operacionais declarados com fonte/vigência — rótulo de exposição **"limite de visitação"**; nunca capacidade ambiental |
| `research.revenue` | `data/revenue.csv` | `place_id` × período × canal/método | `1.0.0` | receita/estorno agregados — `payment`/`receipt` com refs suprimidos ou pseudonimizados |
| `research.sessions` | `data/sessions.csv` | `place_id` × dia civil | `1.0.0` | cobertura operacional agregada (sessões/dia, completude) — `monitoring_session` + projeção `pesquisa` do `data_quality_report` |

Regras das visões:

- Toda visão segue o grão declarado; linha individual de turista/grupo
  **não existe** em visão de pesquisa — onde o join interno for necessário,
  usa `linked` (§3) com pseudônimos, nunca refs reais.
- Colunas de cada visão são as classificadas `manter`/`agregar`/
  `generalizar`/`pseudonimizar` no dicionário 11.4 para a entidade de
  origem; adicionar coluna exige revisão do dicionário primeiro — o export
  nunca inventa campo.
- `media_snapshot` e tipos `BLOCKED` não têm visão (dicionário §6).

## 3. Pedido de export — `export_request`

Objeto JSON que descreve o que o gerador executa. Persistido com o sal no
backend; seus campos são ecoados no manifesto (`request`) para reprodução.

| Campo | Tipo | Regra |
|---|---|---|
| `request_id` | string (`exr_*`) | ID do pedido — distinto de `export_id` (um pedido reproduzido gera novo export) |
| `requested_by_role` | enum | `pesquisador` \| `coordenador` \| `admin` — únicos papéis com `E` na linha de exportação de pesquisa (matriz §3); demais → §11 |
| `period` | object | `{from, to}` RFC 3339 UTC — inclusivo em `from`, exclusivo em `to`; **ou** `civil_dates` abaixo |
| `civil_dates` | array | Alternativa civil: lista `{date: "YYYY-MM-DD"}` em `America/Sao_Paulo`, convertida a janelas UTC; o manifesto registra `civil_tz` |
| `place_ids` | array | Subconjunto do território; vazio/`["*"]` = território inteiro — dentro de `E(ter)` os filtros só **restringem**, nunca ampliam |
| `views` | array | Subconjunto de §2; ausente = todas as visões computáveis no recorte |
| `grain` | enum | `aggregate` (default — só estatísticas) \| `linked` (inclui pseudônimos para join interno do pacote; exige `purpose` declarado) |
| `purpose` | string | Finalidade declarada do estudo — livre, mínimo operacional; registrada no manifesto (governança LGPD, não campo de dados) |
| `quality_window` | enum | `strict` (default — recorte deve ter relatório do próprio período) \| `latest` (aceita o relatório mais recente ≤ `to`, marcado `stale`) |

## 4. Escopo e filtros por papel

Caso de uso da matriz §3: linha "Exportação de pesquisa (`D:pesquisa`,
minimizada)". Esta spec define o produto; a **autorização** continua sendo
a da matriz — nada aqui concede papel novo.

| Papel | Ação matriz | Visões | Filtros permitidos | Restrições desta spec |
|---|---|---|---|---|
| `pesquisador` | `E(ter)` T4 | todas de §2 | `period`/`civil_dates`, `place_ids` ⊆ ter, `views`, `grain`, `quality_window` | `grain=linked` exige `purpose`; recebe só o pacote — sal, mapa e refs reais nunca (N4, §9) |
| `coordenador` | `E(ter)` T3 | todas de §2 | idem | idem — a exportação **operacional completa** dele (`D:operacional+pii`, `E(ter)`) é outro produto e não usa este manifesto |
| `admin` | `E(ter)` | todas de §2 | idem | emissão auditada; não altera conteúdo — `admin` é papel de execução, não de pesquisa |
| `gerente`, `operador`, `agencia_guia`, `display_tv`, `turista` | `—` na linha | nenhuma | — | pedido rejeitado `ROLE_NO_EXPORT` (§11); a CSV operacional do gerente (`E(emp)`) é fora de escopo |

Filtros são sempre **conjuntivos** (AND) e só podem reduzir o recorte do
papel. Não existe filtro que atravesse classe de dados (`pii`/`admin`) nem
que desligue técnica de minimização — `k_min` e transformações vêm do
dicionário, não do pedido.

## 5. Formato do pacote

Layout lógico do pacote (diretório ou `.zip` — transporte é detalhe de
implementação; o conteúdo é o contrato):

```
export_<export_id>/
├── manifest.json          # export_manifest — obrigatório, §6
├── README.txt             # como verificar hashes e ler o manifesto
└── data/
    ├── flow_place_day.csv
    ├── origin.csv
    └── <uma por visão emitida>
```

Regras de serialização (determinismo = reprodutibilidade):

- **CSV:** RFC 4180, UTF-8 sem BOM, header obrigatório, quebra `LF`,
  delimitador `,`, aspas `"` com escape `""`; números com ponto decimal e
  precisão fixa declarada no `view_version`; instantes RFC 3339 UTC;
  datas civis `YYYY-MM-DD` (BRT) onde a visão usa dia civil.
- **Ordenação:** linhas ordenadas por chave de ordenação declarada por
  visão (default: `place_id`, depois `civil_date`/`period`, depois demais
  chaves da esquerda para a direita do header) — nunca por ordem de
  consulta ao backend.
- **JSON:** `manifest.json` UTF-8, chaves ordenadas, indentação 2, `LF`.
- **Nomes:** arquivos fixos por visão (§2) — renomear arquivo muda o hash
  do manifesto e quebra a verificação.

## 6. Manifesto — `export_manifest`

Objeto JSON único por export. Classe de dados: `pesquisa` (metadado do
pacote — sem conteúdo `pii`/`admin`; `request.purpose` é texto de
governança, não de titular).

| Campo | Tipo | Regra |
|---|---|---|
| `export_id` | string (`exp_*`) | ID opaco e imutável do pacote — referência de citação no estudo e no `ai-data-gate` |
| `spec_version` | string SemVer | Versão **desta** spec que gerou o pacote |
| `generated_at` | RFC 3339 UTC | Instante de geração — não participa do `dataset_hash` |
| `request` | object | Eco do `export_request` (§3): `request_id`, `requested_by_role`, `period`/`civil_dates` resolvidos, `place_ids`, `views`, `grain`, `purpose`, `quality_window` |
| `scope` | object | Recorte **efetivo** aplicado: `period:{from,to}` UTC, `civil_tz` quando civil, `place_ids` resolvidos, `input_mode: canonical\|legacy\|mixed` (mesma semântica de data-quality §7), `record_counts` por fonte |
| `transform` | object | `{dict_version, k_min_applied, k_min_source, techniques:[...], pseudonym_salt_fingerprint, pii_detector}` — ver §9 e §10 |
| `lineage` | object | §8 — origem da série, âncoras, versões, qualidade, gerador |
| `files` | array | `{path, view, view_version, rows, bytes, sha256}` — um por arquivo emitido, ordenado por `path` |
| `dataset_hash` | string | §7 — hash do conjunto `data/**` |
| `restrictions` | array | Uso permitido: `["research_only", "no_reidentification", "no_external_linkage"]` — eco das regras M5/N4 e da proibição de reidentificação (dicionário §1 regra 4) |

`k_min_source`: `approved` quando a decisão D1 fixar o limiar;
`candidate_pending_D1` enquanto só existir o candidato `k_min ≥ 5`
(dicionário §1 regra 3 — candidato registrado, nunca assumido aprovado).
O manifesto **declara** o valor aplicado; não decide a lacuna.

## 7. Hash e verificação

Algoritmo único: **SHA-256** (hex lowercase).

1. `files[].sha256` = SHA-256 do conteúdo em bytes do arquivo.
2. `dataset_hash` = SHA-256 da concatenação, em ordem de `path`, de
   `sha256 + "  " + path + "\n"` para cada arquivo — mesmo formato do
   `sha256sum`, verificável com ferramenta padrão.
3. O manifesto não se auto-hasheia (`generated_at` variaria); a prova de
   integridade do **dataset** é `dataset_hash`; a prova do **pacote** é o
   `manifest.json` completo — quem adultera manifesto perde a coerência
   `files[].sha256` × bytes × `dataset_hash`.
4. **Verificação pelo receptor:** recomputar `sha256` de cada arquivo em
   `data/**`, conferir contra `files[]` e recomputar `dataset_hash` —
   divergência = pacote corrompido/adulterado, não usar.
5. **Verificação pela origem (reprodução):** rerodar o gerador com o
   `request` ecoado + sal localizado por `pseudonym_salt_fingerprint`
   sobre a mesma série → `dataset_hash` idêntico. Divergência com série
   inalterada indica bug de geração — registrar como finding, nunca
   "ajustar" o hash.

## 8. Lineage

`lineage` responde: **de onde veio, com que versões, por quem/com quê**.

| Campo | Conteúdo |
|---|---|
| `source` | `canonical_events` \| `legacy_collections` \| `mixed` — espelha `input_mode` |
| `first_event_id`/`last_event_id` | Âncoras da série canônica consultada (quando `canonical`/`mixed`); `null` em legado puro — legado não tem `event_id`, usa `record_window` |
| `record_window` | Legado/`mixed`: `{collections:[...], min_created, max_created}` do recorte consultado |
| `event_count`/`record_count` | Totais consumidos por fonte |
| `schema_versions` | `schema_version` SemVer dos contratos de tipo consumidos (taxonomia §1; envelope) |
| `view_versions` | Mapa `view → view_version` emitidas (espelha `files[]`) |
| `quality` | `{report_refs:[{report_id, scope, spec_version, overall, stale?}], gate_result}` — §10; `stale` quando `quality_window=latest` e o relatório é de período anterior |
| `generator` | `{name, version}` — produtor + versão do gerador (ex.: `export-worker 0.1`) |
| `dict_version` | Espelhado de `transform` para leitura direta do lineage |

Série imutável é âncora: `first/last_event_id` + `event_count` permitem à
origem confirmar que a reprodução leu exatamente o mesmo intervalo — a
mesma garantia que `data-quality.md` §1 declara como pré-requisito do
lineage 11.5.

## 9. Pseudonimização no export (`grain=linked`)

Quando uma visão precisa de join interno (`group_ref`, `visit_ref`,
`session_id`, `payment_ref`, `event_id` — dicionário §1 regra 2):

1. **Derivação:** `pseudonym = base32(HMAC-SHA256(key=salt, msg=ref_opaco))`
   truncado a 20 chars, prefixado pelo tipo (`grp_`, `vst_`, `ses_`…).
   Pseudônimo é estável **dentro do pacote** — mesmo ref, mesmo sal,
   mesma chave → join entre arquivos funciona.
2. **Sal por export:** gerado na emissão, guardado no backend junto ao
   `export_request` persistido; `pseudonym_salt_fingerprint =
   SHA-256(salt_id + salt)` vai ao manifesto. Sal nunca entra no pacote.
3. **Mapa não existe no pacote:** ref→pseudônimo não é entregue nem é
   derivável da chave sem o sal (dicionário §1 regra 2). Reidentificação
   exigiria o sal + a base operacional — ambos fora do alcance do receptor.
4. **`grain=aggregate` (default):** nenhum pseudônimo emitido — joins
   internos são desnecessários em estatística; `pseudonym_salt_fingerprint`
   fica `null`.
5. Pseudônimo de export **não** é identificador operacional: não resolve
   API, não casa com `actor_id`/`device_id`/`tablet_id` (estes são
   `suprimir` absolutos) e não reaparece em export seguinte (sal novo).

## 10. Qualidade como pré-condição de emissão

O gerador consulta o `data_quality_report` do recorte (mesma janela e
`place_ids`; `quality_window` do pedido define o modo) e aplica:

| `overall` do relatório | Efeito na emissão |
|---|---|
| `healthy` | Emite; `gate_result=pass` |
| `attention` | Emite; `gate_result=pass_with_warnings`, `summary` ecoado no lineage |
| `failing` | **Não emite** — rejeição `QUALITY_FAILING` com `report_id` (§11); dado ruim não vira pesquisa |
| `insufficient` | **Não emite** — `INSUFFICIENT_DATA`; janela sem base de conclusão não gera pacote (data-quality §1 princípio 2) |
| sem relatório (`strict`) | **Não emite** — `QUALITY_REPORT_MISSING`; `latest` permite o mais recente ≤ `to` marcado `stale` |

Regras:

- `input_mode=legacy|mixed` emite com `legacy`/`mixed` declarado em
  `scope.input_mode` e `lineage.source` — degradação explícita, nunca
  silenciosa; pacote `legacy` **não** serve sozinho de evidência canônica
  ao gate 12.1 (data-quality §7 regra 2).
- O export registra `transform.pii_detector` (versão do detector
  versionado) quando o dicionário usou a regra `texto livre` no recorte;
  resultado `min.texto_livre_pii > 0` já teria reprovado a qualidade.
- Export emitido **não certifica** o dado — declara a evidência: o
  `summary` vai no lineage para o consumidor (12.1) decidir.

## 11. Rejeições e casos negativos

| Código | Quando |
|---|---|
| `ROLE_NO_EXPORT` | Papel sem `E` na linha de exportação de pesquisa (matriz §3) — gerente, operador, agência, TV, turista |
| `PII_FIELD_REQUESTED` | Pedido cita campo `suprimir`/`pii`/`admin` ou coluna fora do dicionário — N4; a tentativa é registrada em auditoria interna (R10) |
| `PERIOD_INVALID` | `from ≥ to`, `civil_dates` malformada, janela futura |
| `PLACE_OUT_OF_SCOPE` | `place_ids` fora do território/escopo do papel |
| `GRAIN_NEEDS_PURPOSE` | `grain=linked` sem `purpose` |
| `QUALITY_FAILING` / `INSUFFICIENT_DATA` / `QUALITY_REPORT_MISSING` | §10 |
| `EMPTY_WINDOW` | Recorte sem registros/os — não é `insufficient` de qualidade, é janela vazia; não emite pacote |

Rejeição nunca emite pacote parcial; resposta registra `request_id` +
código + motivo — a tentativa fica na auditoria `admin` da origem.

## 12. Relação com outros documentos

| Documento | Relação |
|---|---|
| [`data-dictionary.md`](./data-dictionary.md) | Fonte das visões (§7.2 de lá = §2 aqui), técnicas §1 (`manter`/`agregar`/`generalizar`/`pseudonimizar`/`suprimir`), `dict_version`, `k_min` e a regra do sal — este doc **consome**, não redefine |
| [`data-quality.md`](./data-quality.md) | Fonte do gate de emissão (§10): `report_id`, `spec_version`, `summary`, `input_mode`, `pii_detector` |
| [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) | Fonte dos papéis e do caso N4 — §4 implementa a linha `E(ter)` de pesquisa; autorização não muda aqui |
| [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md) | M1 (sem `pii` sem minimização), M4 (pseudônimos por desenho), M5 (anonimização irreversível; retenção longa R7 do resultado) |
| [`events/README.md`](./events/README.md), [`monitoring-session.md`](./monitoring-session.md) | Envelope, `schema_version` por tipo e série imutável — âncoras do lineage §8 |
| [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) | `civil_dates` ↔ UTC; datas civis BRT nas visões |
| `ai-data-gate.md` (12.1), `synthetic-dataset.md` (15.2) | Consumidores do manifesto — verificação de minimização/qualidade e formato alvo do dataset sintético |

## 13. Plano de validação

1. Cobertura do aceite #101: manifesto com `dataset_hash`, `files[].sha256`
   e `spec_version` + `view_version`/`schema_versions`/`dict_version`
   declarados (§6–§8) — "export reproduz dataset + manifesto com hash e
   schema_version"; tabela §4 define filtros e escopo por papel.
2. Consistência cruzada: visões §2 = dicionário §7.2; técnicas e
   `k_min`/`sal` = dicionário §1; gate §10 = data-quality §4/§5/§7; papéis
   §4 = matriz §3 linha "Exportação de pesquisa" + N4.
3. Exemplo §15 confere campo a campo com §6/§8 (todos os campos do
   manifesto presentes; identificadores sintéticos).
4. Revisão doc: links locais resolvidos; nenhum artefato executável; zero
   alteração funcional (mudança exclusivamente documental).
5. Registro de divergência: nenhuma identificada nesta entrega —
   `monitoring-session.md` §8 já previa "exportação dedicada
   de-identificada" para a audiência Pesquisa.

## 14. Fora de escopo

- Endpoint `/v1/exports`, storage de pacotes, agendamento ou UI —
  depende do scaffold da API v1 (decomposição §8: "Implementação na
  API v1 — bloqueado"). O gerador local determinístico existe em
  `tooling/research_export/generate_export.py` (CSV/JSON agregado ->
  pacote conferido pelo verificador); ele não é o endpoint nem
  agrega dado bruto.
- Exportação CSV **operacional** (`D:operacional+pii`, matriz `E(emp)`/
  `E(ter)` para gerente/coordenador/admin) — produto separado, sem
  manifesto de pesquisa; definida em contrato próprio quando for o caso.
- `k_min` definitivo e demais lacunas D1–D4 da RETENTION — o manifesto
  declara o aplicado (`k_min_source`), não decide.
- Formatos alternativos (Parquet, JSONL por linha, API de query) — CSV
  atende o aceite; extensões versionam `spec_version`.
- Mídia/`media_snapshot` — `BLOCKED` até `MEDIA_PRIVACY_PROTOCOL.md` (#95).
- Reidentificação, devolução de pseudônimos à operação e reimportação —
  proibidos por desenho (§9, M5).
- Dados reais de campo: esta spec descreve o artefato, não executa export
  sobre registros existentes.
- Cartografia/DRP — domínio separado.

## 15. Exemplo — manifesto sintético

Pedido: `pesquisador` pede `flow_place_day` + `origin`, janela civil
2026-11-01..2026-11-15 BRT, `grain=aggregate`, relatório `healthy`.

```json
{
  "export_id": "exp_synth01",
  "spec_version": "1.0.0",
  "generated_at": "2026-11-21T14:30:00Z",
  "request": {
    "request_id": "exr_synth01",
    "requested_by_role": "pesquisador",
    "civil_dates": { "from": "2026-11-01", "to": "2026-11-15" },
    "place_ids": ["plc_synth01", "plc_synth02"],
    "views": ["research.flow_place_day", "research.origin"],
    "grain": "aggregate",
    "purpose": "Estudo de fluxo para o Plano de Manejo — recorte quinzenal",
    "quality_window": "strict"
  },
  "scope": {
    "period": { "from": "2026-11-01T03:00:00Z", "to": "2026-11-16T03:00:00Z" },
    "civil_tz": "America/Sao_Paulo",
    "place_ids": ["plc_synth01", "plc_synth02"],
    "input_mode": "mixed",
    "record_counts": { "canonical_events": 1832, "legacy_records": 410 }
  },
  "transform": {
    "dict_version": "1.0.0",
    "k_min_applied": 5,
    "k_min_source": "candidate_pending_D1",
    "techniques": ["manter", "agregar", "generalizar"],
    "pseudonym_salt_fingerprint": null,
    "pii_detector": "pii-det-1.0"
  },
  "lineage": {
    "source": "mixed",
    "first_event_id": "evt_synth900",
    "last_event_id": "evt_synth2731",
    "record_window": { "collections": ["visits", "place_visits"], "min_created": "2026-11-01T03:02:11Z", "max_created": "2026-11-15T23:58:40Z" },
    "event_count": 1832,
    "record_count": 410,
    "schema_versions": ["1.0.0"],
    "view_versions": { "research.flow_place_day": "1.0.0", "research.origin": "1.0.0" },
    "quality": {
      "report_refs": [
        { "report_id": "dqr_synth77", "scope": "territory_period", "spec_version": "1.0.0", "overall": "healthy" }
      ],
      "gate_result": "pass"
    },
    "generator": { "name": "export-worker", "version": "0.1" },
    "dict_version": "1.0.0"
  },
  "files": [
    { "path": "data/flow_place_day.csv", "view": "research.flow_place_day", "view_version": "1.0.0", "rows": 30, "bytes": 4210, "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" },
    { "path": "data/origin.csv", "view": "research.origin", "view_version": "1.0.0", "rows": 18, "bytes": 1734, "sha256": "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592" }
  ],
  "dataset_hash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "restrictions": ["research_only", "no_reidentification", "no_external_linkage"]
}
```

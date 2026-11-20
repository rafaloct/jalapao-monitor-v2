# Contrato canônico — conteúdo público do atrativo

- **Status:** `PROPOSED` — recorte do epic
  [#7](https://github.com/rafaloct/jalapao-monitor-v2/issues/7) (tarefa 7.1 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#90](https://github.com/rafaloct/jalapao-monitor-v2/issues/90).
- **Escopo:** a **projeção pública do atrativo** — a entidade
  **`public_place_profile`** (documento lido por TV/QR/PWA), a entidade
  **`place_content`** (conteúdo editorial declarado e versionado que alimenta
  os blocos não derivados) e a entidade **`place_notice`** (avisos
  temporários) — campos, comandos `place_content.update`/`place_content.correct`,
  `notice.publish`/`notice.revoke`/`notice.correct`, consultas públicas,
  proveniência, nível de verificação e cadência de atualização **por bloco**.
  Cobre **monitoramento turístico** apenas.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída),
  taxonomia de eventos em [`events/README.md`](./events/README.md) (#97),
  limite operacional e indicadores em
  [`environmental-indicators.md`](./environmental-indicators.md) (#94) e
  matriz de acesso aprovada (ata na #13,
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md)). Nenhuma API
  implementada — este documento é especificação.
- **Exemplos:** payloads inline — identificadores **sintéticos**.
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Princípios — o que pode ser público

O `public_place_profile` é a **única** visão que `turista`, `display_tv` e
`agencia_guia` (agregada) recebem do atrativo (matriz §3, linhas "Display/TV
visão pública" e "places catálogo público"). Quatro regras derivam da matriz e
do epic #7 e valem para todo o documento:

1. **Classe única `publico`.** Todo campo do documento público pertence à
   classe `publico` da matriz §2. Campos `operacional`, `pii`, `pesquisa` ou
   `admin` **nunca** aparecem — nem como saída, nem como `*_ref` enumerável
   que identifique pessoa, reserva, visita ou dispositivo (N3, N6, T6, T7).
2. **Proibido PII em qualquer campo.** A lista de exclusão é explícita e
   testável — §15-P2. Texto livre é `pii`-adjacente na origem (matriz §2) e só
   projeta em `publico` após verificação declarada (§7, §15-P5).
3. **Limite operacional nunca é capacidade ambiental.** O teto de visitação
   aparece como `visitation_limit` com rótulo fixo **"limite de visitação"** —
   nunca "capacidade", "capacidade de carga" ou cognatos
   ([`environmental-indicators.md`](./environmental-indicators.md) §1/§10-S7).
   A divergência `places.capacity_total` ↔ `publico` registrada naquele
   contrato (§11) é **resolvida aqui** pelo re-etiquetamento — §17.
4. **Proveniência obrigatória.** Nenhum bloco existe sem `meta` completa:
   origem, nível de verificação, `updated_at`, `valid_until` e cadência
   (§7) — o público vê *de onde veio* e *quão verificada* está cada
   informação (aceite do epic #7).

## 2. Entidade `public_place_profile` — documento público

Read model por atrativo, servido pelas consultas do §11. Não tem comando
próprio: é **projeção** de cadastro (`places`), conteúdo editorial
(`place_content`, §9), avisos (`place_notice`, §8) e eventos de outros
contratos (sessão, `visit.*`/`queue_event`, `operational_limit`,
`environmental_observation`, `decision_log`).

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `place_id` | string | `publico` | ID opaco do atrativo — chave de consulta e vínculo do QR |
| `schema_version` | string | `publico` | SemVer deste contrato (ex.: `"1.0.0"`) |
| `profile_version` | integer | `publico` | Versão do documento projetado; incrementa a cada mudança de qualquer bloco — cliente detecta novidade por comparação |
| `generated_at` | RFC 3339 UTC | `publico` | `server_timestamp` da projeção |
| `identity` | object | `publico` | §3 — quem é o atrativo |
| `status` | object | `publico` | §4 — aberto/pausado/lotado/fechado |
| `flow` | object | `publico` | §5 — intensidade agregada, fila, espera, limite de visitação |
| `info` | object | `publico` | §6 — horário, regras, acessibilidade, infraestrutura, orientação ambiental, condições |
| `notices` | array | `publico` | §8 — avisos temporários vigentes |
| `services` | array | `publico` | §10 — serviços/produtos locais validados |

Cada bloco (`identity`, `status`, `flow`, `info`, itens de `notices` e
`services`) carrega sua própria `meta` (§7): o documento expõe proveniência
**por bloco**, não no rodapé — uma TV pode mostrar "intensidade verificada às
14:32" junto a "acessibilidade declarada pela gestão em 10/2026".

Exemplo do documento público (campos de envelope omitidos por clareza):

```json
{
  "place_id": "plc_synth03",
  "schema_version": "1.0.0",
  "profile_version": 41,
  "generated_at": "2026-11-20T17:32:00Z",
  "identity": {
    "name": "Fervedouro do Sossego",
    "type": "fervedouro",
    "region": "Circuito Dunas",
    "summary": "Fervedouro com deck e área de descanso.",
    "meta": { "source_role": "gerente", "source_label": "Gestão do local",
              "verification_level": "coordinator",
              "updated_at": "2026-10-30T14:00:00Z", "valid_until": null,
              "update_cadence": "periodic", "stale_after": "2027-01-28T14:00:00Z" }
  },
  "status": {
    "operating_state": "full",
    "reason_kind": "at_limit",
    "reason_text": null,
    "since": "2026-11-20T17:10:00Z",
    "meta": { "source_role": "sistema", "source_label": "Cálculo operacional",
              "verification_level": "none",
              "updated_at": "2026-11-20T17:10:00Z", "valid_until": null,
              "update_cadence": "realtime", "stale_after": "2026-11-20T17:15:00Z" }
  },
  "flow": {
    "occupancy": 12,
    "queue_groups": 3,
    "flow_band": "at_limit",
    "wait_estimate": "moderate",
    "wait_minutes_max": 40,
    "visitation_limit": { "kind": "simultaneous_water", "value": 12, "unit": "pax",
                          "label": "limite de visitação" },
    "meta": { "source_role": "sistema", "source_label": "Cálculo operacional",
              "verification_level": "none",
              "updated_at": "2026-11-20T17:10:00Z", "valid_until": null,
              "update_cadence": "realtime", "stale_after": "2026-11-20T17:15:00Z" }
  }
}
```

## 3. Bloco `identity` — quem é o atrativo

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `name` | string | `publico` | `places.name` do cadastro — matriz §2 `publico` |
| `type` | enum | `publico` | `fervedouro \| cachoeira \| restaurante \| pousada \| fazenda \| chacaras \| loja \| atrativo_cultural` — rótulo de exibição por tipo |
| `region` | string \| null | `publico` | Região/roteiro aproximado (ex.: `"Circuito Dunas"`) — **declarado** em `place_content`; nunca coordenada exata |
| `summary` | string \| null | `publico` | Descrição curta — `places.description` revisto; texto livre → exige verificação antes de projetar (§15-P5) |
| `geo` | — | `operacional` | **Ausente do documento público.** `latitude`/`longitude` de `places` são classe `operacional` neste contrato (matriz §2 não as lista como `publico`); exibição de mapa exato fica para revisão — o público recebe `region` e o endereço/rota textual |

## 4. Bloco `status` — estado operacional derivado

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `operating_state` | enum | `publico` | `open \| paused \| full \| closed \| unknown` — derivação abaixo; **nunca** um campo escrito à mão |
| `reason_kind` | enum | `publico` | Por que está assim: `operating_hours` (fora do horário) \| `temporary_closure` (decisão registrada) \| `pause` (suspensão declarada) \| `at_limit` \| `no_session` \| `place_inactive` \| `stale` (dado vencido) |
| `reason_text` | string \| null | `publico` | Explicação curta vigente — vem de `place_notice` ativo (§8) ou de `decision_log(kind=temporary_closure)`; sempre texto já verificado pela origem |
| `since` | RFC 3339 UTC | `publico` | Início do estado corrente |
| `meta` | object | `publico` | `source_role=sistema`, `update_cadence=realtime` |

**Derivação (ordem de precedência — a primeira que vale define o estado):**

| Estado | Condição |
|---|---|
| `closed` | `places.status ≠ active` (`place_inactive`); ou `decision_log(kind=temporary_closure)` vigente; ou fora de `operating_hours`/`no_session` sem sessão `open` |
| `paused` | sessão `open` + aviso `kind=suspension` vigente ou decisão de suspensão temporária — admissão de novos visitantes suspensa |
| `full` | `occupancy ≥ visitation_limit.value` vigente **ou** `queue_groups ≥ queue_max` do limite `queue_max` — rótulo de exibição "lotado" |
| `open` | sessão `open`, dentro do horário, sem fechamento/pausa vigente, não lotado |
| `unknown` | `updated_at` da fonte operacional mais velho que `stale_after` — o display declara "sem informação recente" em vez de mostrar estado velho como atual (THREAT_MODEL §3.3-D) |

`operating_state` e `reason_kind` são enums — estruturalmente incapazes de
carregar PII; `reason_text` só re-exibe texto já verificado da origem (aviso
ou decisão), nunca um segundo texto livre.

## 5. Bloco `flow` — intensidade agregada, fila e espera

Todos os campos são **agregados derivados** de `visit.*`/`queue_event` +
`operational_limit` — nunca um registro individual (matriz §3 "Display/TV
visão pública"; §15-P6). `source_role=sistema`, `update_cadence=realtime`,
`verification_level=none` (é cálculo, não declaração — o rótulo honesto é
"estimativa operacional").

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `occupancy` | integer \| null | `publico` | Pessoas na área/na água agora — agregado de `visit.*` (taxonomia §2.2: "projeção pública = ocupação agregada"); `null` sem sessão |
| `queue_groups` | integer \| null | `publico` | Grupos em fila — agregado de `queue_event` (§2.1: "posição/tamanho agregado da fila") |
| `flow_band` | enum | `publico` | `calm \| moderate \| busy \| at_limit` — faixa de `occupancy/visitation_limit` (0–49%, 50–79%, 80–99%, ≥100%); sem limite vigente, a faixa deriva de `queue_groups` (0 / 1–2 / 3–5 / >5) — regra de faixa fixa do read model |
| `wait_estimate` | enum | `publico` | `none \| short \| moderate \| long` — estimativa de espera da fila (`queue_groups × cycle_minutes` quando o atrativo tem limite `cycle_minutes`; senão faixa por tamanho de fila). Marcado como **estimativa**, nunca promessa |
| `wait_minutes_max` | integer \| null | `publico` | Teto da estimativa em minutos; `null` quando `wait_estimate=none` ou base insuficiente — honestidade exige omitir número sem cálculo |
| `visitation_limit` | object \| null | `publico` | Teto vigente: `kind` (do enum `operational_limit`), `value`, `unit`, **`label` fixo `"limite de visitação"`** — §1-3; `null` quando nenhum `operational_limit` `active` existe para o atrativo |

`visitation_limit` projeta `kind`/`value`/`unit` de `operational_limit`
([`environmental-indicators.md`](./environmental-indicators.md) §5/§8); os
campos `decision_ref`, `basis_ref`, `responsible`, `source_kind` e `notes` do
limite são `operacional` e **não** aparecem — o público recebe o teto e o
rótulo, a governança fica no stream operacional.

## 6. Bloco `info` — conteúdo declarado do atrativo

Bloco alimentado por `place_content` (§9). Cada sub-bloco tem sua `meta`
própria; sub-blocos de texto livre só projetam após verificação (§15-P5).

| Sub-bloco | Campo | Tipo | Classe | Regra |
|---|---|---|---|---|
| `operating_hours` | `text` | string \| null | `publico` | Horário de funcionamento — origem `places.operating_hours`/`place_content`; texto livre → verificado |
| `operating_hours` | `note` | string \| null | `publico` | Observação de horário (ex.: "fecha em feriado") — verificado |
| `rules` | `key` | enum | `publico` | `group_size_max \| cycle_minutes \| queue_max \| no_sunscreen \| no_pets \| guide_required \| custom` |
| `rules` | `text` | string | `publico` | Texto da regra — regras `origin=limit` geradas do `operational_limit` vigente são estruturadas (sem verificação); `origin=policy/guidance` é texto livre → verificado |
| `rules` | `origin` | enum | `publico` | `limit` (derivada do teto) \| `policy` (declarada pela gestão) \| `guidance` (orientação ambiental §6 `environmental_guidance`) |
| `accessibility` | `feature` | enum | `publico` | `wheelchair_path \| accessible_restroom \| handrail \| ramp \| flat_trail \| steps \| uneven_trail \| water_entry_aid \| shaded_rest` — extensível por revisão do contrato |
| `accessibility` | `state` | enum | `publico` | `available \| partial \| unavailable \| unknown` — declarado; `unknown` é resposta honesta, não omissão |
| `infrastructure` | `feature` | enum | `publico` | `parking \| restroom \| food \| drinking_water \| shade \| first_aid \| locker \| viewpoint` |
| `infrastructure` | `state` | enum | `publico` | `available \| partial \| unavailable \| unknown` |
| `environmental_guidance` | `code` | enum | `publico` | `pack_trash \| stay_on_trail \| no_sunscreen \| water_time_limit \| no_drone \| quiet_zone \| custom` |
| `environmental_guidance` | `text` | string | `publico` | Orientação ao visitante — texto livre → verificado |
| `access_condition` | `scale` | enum | `publico` | `normal \| restricted \| interrupted` — projeção de `environmental_observation` do indicador `access_condition` (`visibility ∋ publico`, catálogo §3 do contrato 9.1) |
| `access_condition` | `valid_until` | RFC 3339 UTC | `publico` | Vigência da observação — vencida, o sub-bloco declara "sem dado vigente", nunca exibe expirado como atual |
| `trail_condition` | `scale` | enum | `publico` | `open \| restricted \| closed` — projeção do indicador `trail_condition` (`visibility ∋ publico`) |
| `trail_condition` | `valid_until` | RFC 3339 UTC | `publico` | Idem `access_condition` |

Sub-blocos ausentes no `place_content` simplesmente não aparecem — o documento
público **não inventa** acessibilidade, regras ou condições.

## 7. `meta` — proveniência, verificação e cadência por bloco

Todo bloco/sub-bloco do documento público carrega `meta`; campos `operacional`
da `meta` interna ficam fora da projeção.

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `source_role` | enum | `publico` | Papel da fonte: `operador \| gerente \| coordenador \| externo \| sistema` — rótulo de papel, nunca pessoa |
| `source_label` | string | `publico` | Rótulo de exibição fixo por `source_role` ("Gestão do local", "Coordenação territorial", "Órgão externo", "Cálculo operacional", "Monitor de campo") |
| `source_ref` | string | `operacional` | Referência opaca à origem (`dec_*`, `obs_*`, versão do `place_content`, `evt_*`) — **só no stream operacional**; o público recebe papel e rótulo, não a âncora |
| `verification_level` | enum | `publico` | `none \| peer \| coordinator` — mesmo enum de `indicator.verification` (contrato 9.1 §2); exibido como "declarado / revisado / verificado pela coordenação" |
| `verified_by` | string \| null | `operacional` | `actor_id` do verificador — trilha operacional, nunca pública |
| `updated_at` | RFC 3339 UTC | `publico` | Última atualização do conteúdo do bloco (`server_timestamp` do evento de origem) |
| `valid_until` | RFC 3339 UTC \| null | `publico` | Fim de vigência declarado quando a origem tem uma (avisos, condições) — dado vencido nunca é exibido como atual |
| `update_cadence` | enum | `publico` | `realtime` (evento a evento, `stale_after` em minutos) \| `intraday` (revisto a cada dia de operação) \| `periodic` (revisão programada, ex.: P30D/P90D) \| `on_change` (só muda por novo registro) |
| `stale_after` | RFC 3339 UTC | `publico` | `updated_at + cadence` computado — o display pode mostrar "desatualizado desde HH:MM" em vez de dado velho silencioso |

**Regra de cadência por bloco (default do read model):**

| Bloco | `update_cadence` | `stale_after` típico |
|---|---|---|
| `status`, `flow` | `realtime` | `updated_at + PT5M` |
| `info.operating_hours`, `info.rules` | `intraday` | `updated_at + P1D` |
| `info.accessibility`, `info.infrastructure`, `identity` | `periodic` | `updated_at + P90D` |
| `info.access_condition`, `info.trail_condition` | `on_change` | `valid_until` da observação |
| `notices` | `on_change` | `effective_until` do aviso |
| `services` | `periodic` | `updated_at + P30D` |

## 8. Entidade `place_notice` — avisos temporários

Recurso criado por `notice.publish`; `entity` = `"place_notice"`. É o canal
dos **avisos temporários** do epic ("fecha amanhã", "trilha interditada",
"sem água potável hoje"). Classe do registro: `operacional`; a projeção no
bloco `notices` é `publico` após a regra de texto livre (§15-P5).

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `notice_id` | string (`ntc_*`) | sim (servidor) | `operacional` | ID opaco; `entity_id` do envelope — ausente da projeção pública (§15-P6) |
| `place_id` | string | sim | `operacional` | Atrativo do aviso |
| `kind` | enum | sim | `publico` | `info \| warning \| suspension \| closure` — `suspension` alimenta `status.paused`; `closure` curto-prazo coexiste com `decision_log` de fechamento |
| `text` | string | sim | `publico` | Texto do aviso — **texto livre: projeta só quando `verification_status=verified`** (§15-P5); rascunho não verificado permanece `pending_verification` |
| `effective_from` | RFC 3339 UTC | sim | `publico` | Início da vigência exibida |
| `effective_until` | RFC 3339 UTC \| null | não | `publico` | Fim da vigência; `null` = até revogação — aviso sem prazo exige revisão periódica (`stale_after` `on_change` + revalidação) |
| `source_role` | enum | sim | `publico` | `operador \| gerente \| coordenador \| externo` — quem informa |
| `source_ref` | string \| null | não | `operacional` | Origem opaca (`dec_*`, laudo, órgão) — nunca pública |
| `verification_status` | enum | sim (servidor) | `operacional` | `unverified \| verified` — trilha; o público vê o resultado em `meta.verification_level` |
| `verified_by` | string \| null | condicional | `operacional` | Obrigatório em `verified` |
| `state` | enum | sim (servidor) | `operacional` | `pending_verification \| published \| revoked \| expired` |
| `notes` | string \| null | não | `operacional` | Nota interna — `pii`-adjacente, nunca projetada |

**Máquina de estados:** `pending_verification` (nasce quando `text` é de
`source_role≠coordenador` e exige verificação) → `published` (texto verificado
via `notice.correct`, ou autor `source_role=coordenador` — a coordenação é a
instância verificadora máxima) → `revoked` (retirado antes do
prazo por `notice.revoke`) \| `expired` (detectado na projeção quando
`effective_until` passa — o aviso permanece na trilha).

**Projeção no bloco `notices`:** cada item expõe `kind`, `text`,
`effective_from`, `effective_until` e `meta` — `notice_id`, `source_ref`,
`verified_by`, `notes` ficam no stream operacional.

## 9. Entidade `place_content` — conteúdo editorial versionado

Recurso-fonte dos blocos declarativos (`identity.region/summary`, todo o
`info`, `services`). Chave natural `place_id` → **um documento por
atrativo**, `version` otimista do envelope. Classe: `operacional` (a minuta
pode conter texto ainda não verificado — `pii`-adjacente até verificação);
somente a projeção §6/§10 é `publico`.

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `content_id` | string (`ctn_*`) | sim (servidor) | `operacional` | `entity_id` do envelope |
| `place_id` | string | sim | `operacional` | Chave natural — unicidade por atrativo |
| `version` | integer | sim (servidor) | `operacional` | Versão otimista — `place_content.update` com `base_version` divergente rejeita `CONTENT_VERSION_CONFLICT` (409) |
| `region`, `summary`, `operating_hours`, `rules`, `accessibility`, `infrastructure`, `environmental_guidance`, `local_services` | conforme §6/§10 | não | `operacional`→`publico` na projeção | Cada sub-bloco carrega `verification_status` próprio (`unverified\|verified`) e `updated_at` — atualizar um sub-bloco não invalida a verificação dos demais |
| `updated_by_role` | enum | sim | `operacional` | Papel do último autor — alimenta `meta.source_role` |
| `source_ref` | string \| null | não | `operacional` | Documento de referência (portaria, material da gestão) |

## 10. Bloco `services` — serviços/produtos locais validados

Eco direto da regra do epic #7: *"recomendações futuras só para locais
validados e interessados em visitação"*. Este bloco **não é recomendação
automática** — é a lista declarada e validada de serviços do entorno.

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `name` | string | `publico` | Nome do serviço/empreendimento — identificador **organizacional**, não pessoal; texto livre → verificado |
| `kind` | enum | `publico` | `food \| lodging \| craft \| guide \| transport \| other` |
| `link` | string \| null | `publico` | URL institucional/contato público do serviço — verificado; **proibido** telefone pessoal (é `pii`) |
| `validated` | boolean | `operacional` | Portão interno: só `true` projeta — validação registrada em `place_content` por `coordenador` |
| `interest_gate` | boolean | `operacional` | Portão interno: o empreendimento precisa declarar interesse em visitação (indicador `visitation_interest` — visibilidade `coordenacao`) para ser listado; o valor do interesse **não** é publicado |

Serviço sem `validated ∧ interest_gate` não existe para o público — o bloco
nunca vira vitrine de quem não pediu para estar nela.

## 11. Consultas

| Consulta | Audiência | Uso |
|---|---|---|
| `GET /v1/public/places/{place_id}/profile` | pública (`turista`, `display_tv`, `agencia_guia` agg) | Documento completo §2 — resposta do QR do atrativo e do feed da TV (snapshot inicial + atualização por `profile_version`) |
| `GET /v1/public/places/{place_id}/status` | pública | Mínimo: `operating_state`, `reason_kind`, `flow` + `meta.updated_at` — poll leve da TV/PWA |
| `GET /v1/place_contents/{place_id}` | operacional | `place_content` com minutas e `verification_status` por sub-bloco |
| `GET /v1/place_notices?place_id={p}&state={s}` | operacional | Avisos por estado — trilha completa, inclui `revoked`/`expired` |
| `GET /v1/commands/{idempotency_key}` | operacional | Retry dos comandos §12 (F3) |

**Anti-enumeração (N9):** o endpoint público responde por `place_id`
conhecido (impresso no QR) — não há listagem pública de atrativos neste
contrato; um índice territorial público depende de decisão própria (o
catálogo editorial `data/catalog/` já existe como fonte curada, ver
[`catalog/README.md`](./catalog/README.md)).

## 12. Comandos (envelope de `monitoring-session.md` §1–§3)

### 12.1 `place_content.update` — declarar/atualizar conteúdo editorial

```json
"payload": {
  "place_id": "plc_synth03",
  "base_version": 7,
  "region": "Circuito Dunas",
  "operating_hours": { "text": "08:00-17:00", "note": "feche a porteira ao sair" },
  "rules": [
    { "key": "no_sunscreen", "text": "Não usar protetor solar na água", "origin": "guidance" }
  ],
  "accessibility": [
    { "feature": "steps", "state": "available" },
    { "feature": "wheelchair_path", "state": "unavailable" }
  ],
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `place_id` `active`; ator autorizado (§14); `base_version` = `version` corrente quando informado |
| Chave natural | `place_id` — cria o documento na primeira escrita, atualiza depois |
| Transição | grava `place_content.updated`, `version+1`; cada sub-bloco alterado recua `verification_status=unverified` **naquele sub-bloco** — texto novo não herda verificação do texto anterior |
| Conflitos | `CONTENT_VERSION_CONFLICT` (409); `FORBIDDEN_PLACE` (403); `PLACE_INACTIVE` (409) |

### 12.2 `place_content.correct` — correção e verificação

Mesmo padrão de `observation.correct` (contrato 9.1 §6.4): correção pontual
por campo e **verificação** (`field:"verification_status"`, `value:"verified"`
+ `verified_by`) são o mesmo verbo — verificar não reescreve a minuta, anexa
estado.

```json
"payload": { "supersedes_event_id": "evt_synth52", "field": "verification_status", "block": "operating_hours", "value": "verified", "reason": "conferido com a portaria afixada no local" }
```

| Aspecto | Regra |
|---|---|
| Corrigíveis | qualquer sub-bloco §9; `verification_status` por sub-bloco |
| Verificação | `verified` exige papel compatível com a política do sub-bloco — texto livre pede `coordinator`; campos estruturados aceitam `peer` (segundo usuário do mesmo empreendimento) — `FORBIDDEN_VERIFICATION` (403) |

### 12.3 `notice.publish` — publicar aviso

```json
"payload": {
  "place_id": "plc_synth03",
  "kind": "warning",
  "text": "Acesso pela ponte da trilha norte até 30/11",
  "effective_from": "2026-11-21T03:00:00Z",
  "effective_until": "2026-11-30T03:00:00Z",
  "source_role": "coordenador",
  "source_ref": "dec_synth21",
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | ator autorizado (§14); `effective_until > effective_from` quando presente |
| Transição | `source_role=coordenador` → nasce `published`; demais papéis → `pending_verification` até `notice.correct` verificar; emite `notice.published` |
| Conflitos | `FORBIDDEN_PLACE` (403); `NOTICE_WINDOW_INVALID` (422) |

### 12.4 `notice.revoke` — retirar aviso antes do prazo

```json
"payload": { "notice_ref": "ntc_synth09", "reason": "ponte liberada mais cedo" }
```

| Aspecto | Regra |
|---|---|
| Transição | `published → revoked`; emite `notice.revoked` — a projeção pública remove o item na próxima `profile_version`; a trilha permanece |

### 12.5 `notice.correct` — correção e verificação

| Aspecto | Regra |
|---|---|
| Corrigíveis | `text`, `effective_from`, `effective_until`, `kind`, `verification_status` |
| Re-verificação | alterar `text` recua o aviso para `pending_verification` — aviso editado não herda verificação |

## 13. Projeções por audiência

| Audiência | Recebe | Exclui |
|---|---|---|
| Pública (`turista` QR, `display_tv`, `agencia_guia` agg) | `public_place_profile` §2 — blocos e `meta` `publico` | `source_ref`, `verified_by`, `notice_id`, `notes`, `validated`/`interest_gate`, versões internas, **qualquer campo §15-P2** |
| Operacional (operador/gerente/coordenador no próprio escopo) | `place_content`, `place_notice` completos + eventos `place_content.*`, `notice.*` com envelope | — |
| Pesquisa | nada deste contrato — conteúdo público não é dado de pesquisa; séries vêm dos contratos de evento | identificadores de autor/verificador |

## 14. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `place_content.update` | `place_content.correct` (verificar) | `notice.*` | leitura |
|---|---|---|---|---|
| Operador | — | não | atr — `source_role=operador` | perfil público + operacional do atrativo |
| Gerente | emp | peer no próprio emp (campos estruturados) | emp — `source_role=gerente` | emp |
| Coordenador | ter | sim (texto livre e `coordinator`) | ter — `source_role=coordenador` (nasce `published`) | território |
| Pesquisador | — | não | — | projeção pública; pesquisa não consome este contrato |
| Admin técnico | ter | sim | ter | tudo + auditoria |
| `display_tv`, `turista`, `agencia_guia` | — | — | — | `public_place_profile` apenas |

## 15. Salvaguardas verificáveis (aceite da #90)

| # | Regra | Verificação |
|---|---|---|
| P1 | Todo campo do contrato declarado com classe `publico` ou `operacional` nas tabelas §2–§10 — conferência campo a campo §16 | Revisão doc |
| P2 | **PII nunca:** `owner_name`, `contact_phone`, `guest_name`, `group_name`, `origin_city` individual, `notes` operacional, `tablet_id`, `actor_id`, `device_id`, `idempotency_key`, telefone pessoal em `services.link`, `visit_ref`/`group_ref`/`reservation_ref`/`voucher_ref` de terceiros — ausentes de qualquer saída `publico` | Lista fechada + revisão da projeção |
| P3 | `"capacidade"`/`"capacidade de carga"`/`"carrying_capacity"` nunca aparecem como campo, enum, rótulo ou saída — `visitation_limit` usa o rótulo fixo **"limite de visitação"** | Grep do contrato + caso de teste da projeção |
| P4 | Nenhum bloco sem `meta` completa (`source_role`, `verification_level`, `updated_at`, `valid_until`, `update_cadence`, `stale_after`) — informação sem origem declarada não é pública | Validação do documento §2 |
| P5 | Texto livre (`summary`, `operating_hours.text/note`, `rules` não-`limit`, `environmental_guidance.text`, `notice.text`, `services.name/link`) só projeta em `publico` com `verification_status=verified` — minimização declarada exigida pela matriz §2 | Caso de teste da projeção |
| P6 | `flow` e `status` são sempre agregados/derivados — nenhum `visit_ref`, `group_ref`, voucher ou registro individual entra na resposta pública (N3/N6/T6) | Revisão §4/§5 + teste N6 |
| P7 | `services` só projeta itens `validated ∧ interest_gate` — nenhuma vitrine não consentida nem recomendação automática (epic #7) | Revisão §10 |
| P8 | Dado vencido (`stale_after`/`valid_until`/`effective_until` passado) nunca é exibido como atual — display degrada para "desatualizado"/"sem dado vigente" (THREAT_MODEL §3.3-D) | Revisão §4/§7 |

**Checklist (revisão doc — aceite):**

- [ ] Todo campo classificado `publico`/`operacional` — conferência §16
- [ ] Proibido PII em qualquer campo — lista P2 conferida campo a campo
- [ ] Nenhuma ocorrência de "capacidade" como campo/rótulo — `visitation_limit.label="limite de visitação"` (P3)
- [ ] `meta` completa em todo bloco (P4); texto livre verificado (P5)
- [ ] Projeções agregadas sem registro individual (P6); serviços com duplo portão (P7)

## 16. Conferência campo a campo contra `ACCESS_MATRIX.md` §2

**Campos `publico` do documento** — cada um ancorado na classe `publico` da
matriz ("nome do local, tipo, capacidade, ocupação/status agregado, horário")
ou em projeção declarada:

| Campo público | Base na matriz §2 / origem |
|---|---|
| `place_id`, `schema_version`, `profile_version`, `generated_at` | Identificadores/metadados opacos do documento — sem conteúdo de pessoa |
| `identity.name`, `identity.type` | `places.name/type` — `publico` explícito |
| `identity.region`, `identity.summary` | Conteúdo editorial do atrativo; `summary` texto livre → verificado (P5) |
| `status.*` | "status agregado" — `publico` explícito |
| `flow.occupancy`, `flow.queue_groups` | "ocupação agregada" — `publico` explícito |
| `flow.flow_band`, `flow.wait_*` | Derivação agregada dos anteriores — mesma classe |
| `flow.visitation_limit` | `capacity_total` era `publico` na matriz; **re-etiquetado** como limite operacional com rótulo "limite de visitação" — fecha a divergência registrada em `environmental-indicators.md` §11/S7 |
| `info.*` | Horário e conteúdo declarado — `operating_hours` é `publico` explícito; demais itens declarados/verificados (P5) |
| `notices[]` | Aviso público verificado — texto verificado (P5) |
| `services[]` | Conteúdo organizacional validado — identificador de empreendimento, não de pessoa (P7) |
| `meta.source_role`, `source_label`, `verification_level`, `updated_at`, `valid_until`, `update_cadence`, `stale_after` | Metadados de proveniência — rótulos de papel e tempo, sem pessoa |

**Campos `operacional` (nunca projetados):** `geo`/`latitude`/`longitude`,
`source_ref`, `verified_by`, `notice_id`, `content_id`, `place_id` das
entidades internas (`place_notice`, `place_content` — o `place_id` público é o
do documento §2), `notes`, `verification_status`, `validated`,
`interest_gate`, `version`, `updated_by_role`, `places.owner_name`,
`places.contact_phone` (PII — proibidos até do `operacional` deste contrato:
ficam na collection de cadastro), `decision_ref`/`basis_ref`/`responsible` de
`operational_limit`, envelope completo (`actor_id`, `device_id`,
`idempotency_key`, `reason`).

## 17. Relação com o baseline legado (sem migração aqui)

| Legado | Leitura no contrato | Observação |
|---|---|---|
| `places.name` | `identity.name` | Direto |
| `places.type` | `identity.type` | Mesmo enum |
| `places.description` | `identity.summary` | Texto livre — publica após verificação (P5) |
| `places.operating_hours` | `info.operating_hours.text` | String livre legada → verificada |
| `places.capacity_total` | `flow.visitation_limit` | **Re-etiquetamento** — rótulo público "limite de visitação"; divergência da matriz resolvida aqui (env-ind §11) |
| `places.status` | insumo de `status.operating_state` | `≠active` → `closed/place_inactive` |
| `places.latitude`/`longitude` | `identity.geo` = `operacional` | Não publicado — ver §3 |
| `places.owner_name`/`contact_phone` | — | `pii` da matriz — jamais neste documento |
| `places.photo_ids` | — | Mídia depende do protocolo #10 (`BLOCKED` na taxonomia §2.9) — nenhuma foto neste contrato |
| `visits`/`place_visits` (agregados) | `flow.*` | Mesma agregação já feita pelo Hub |
| Acessibilidade, regras, orientação ambiental, avisos, serviços, `meta` | `place_content`/`place_notice` | **Gap:** não existe no legado; fonte é a API v1 alvo — nenhuma collection PocketBase alterada |

## 18. Plano de validação

1. Revisão doc: links locais resolvidos; padrão `monitoring-session.md`/
   `environmental-indicators.md`; zero artefato executável novo.
2. **Conferência campo a campo** §16 contra `ACCESS_MATRIX.md` §2 — aceite
   "todo campo classificado" verificado linha a linha.
3. Checklist de salvaguardas §15 item a item — inclusive grep de
   `capacidade`/`capacity` fora das menções proibitivas.
4. Payloads inline seguem o envelope
   `schema/command-envelope.schema.json` (campos do envelope omitidos por
   clareza — `"payload"` é o objeto exibido).
5. Revisão cruzada: epic #7 (conteúdo e regras), matriz §2/§3/§4 (classes,
   N3/N6/N9/T6/T7), contrato 9.1 §8 (projeção pública de indicadores/limite),
   taxonomia §2.1–§2.2 (projeção pública de fila/ocupação), THREAT_MODEL
   §3.3 (feed público de TV).

## 19. Fora de escopo

- IA do PWA (páginas, estados, a11y, QR/links) — tarefa 7.2
  (`docs/proposals/PWA_IA.md`), que consome este documento.
- Consulta do próprio voucher/posição por token — tarefa 7.3
  (`public-voucher-query.md`); `voucher_event` é GAP de #5 (taxonomia §5).
- Workflow de fechamento temporário detalhado (9.3) — este contrato apenas
  **projeta** `temporary_closure`/`reopening` de `decision_log`.
- Índice territorial público de atrativos — decisão própria (§11); o
  catálogo editorial `data/catalog/` é fonte curada separada.
- Mídia/fotos — epic #10 (`BLOCKED` até protocolo de privacidade).
- Implementação de API, PWA, TV feed ou qualquer código; alteração de
  collections PocketBase (§17).
- Cartografia/DRP — domínio separado.

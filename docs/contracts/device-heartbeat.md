# Spec — heartbeat e alerta de offline da frota

- **Status:** `PROPOSED` — recorte do epic
  [#14](https://github.com/rafaloct/jalapao-monitor-v2/issues/14) (tarefa 14.2
  da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#109](https://github.com/rafaloct/jalapao-monitor-v2/issues/109).
- **Escopo:** o **sinal de vivacidade** (`heartbeat`) dos dispositivos
  credenciáveis — payload, intervalo e cadência —, os **limiares de
  indisponibilidade por tipo de dispositivo**, os **estados derivados de
  alcançabilidade**, o **alerta de offline** (`fleet_alert`) e o
  **diagnóstico de rede** (campos de conectividade, relatório `net_diag` e
  correlação dispositivo × site × backend). Monitoramento turístico apenas —
  cartografia/DRP é domínio separado.
- **Depende de:** inventário de dispositivos
  [`../operations/DEVICE_INVENTORY.md`](../operations/DEVICE_INVENTORY.md) +
  [`../../data/devices/inventory.schema.json`](../../data/devices/inventory.schema.json)
  (#108, `DEPENDS_ON` da #109), ciclo de vida e credencial de dispositivo em
  [`device-lifecycle.md`](./device-lifecycle.md) (#106 — papéis de token,
  `GET /v1/devices/self`, §8 "endpoints fora do envelope"), envelope aprovado
  em [`monitoring-session.md`](./monitoring-session.md) (#23), matriz de
  acesso aprovada (ata na #13,
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §2, §5 e
  linha `devices` T9), taxonomia de eventos em
  [`events/README.md`](./events/README.md) (#97) e política de tempo da ADR
  0001 §5 (F1–F7). Nenhuma API implementada — este documento é especificação.
- **Exemplos:** payloads inline — identificadores **sintéticos**.

> **Recorte v0 implementado (#277):** enquanto a API `/v1/devices` não
> existe, o app de campo grava o próprio estado na coleção PocketBase
> `device_status` (ver [`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md)) no
> fim de cada ciclo de sync, e o `/painel` mostra uma linha por tablet (aba
> "Tablets"). Cobre "o tablet está vivo, com conta e com a fila andando?".
> Não cobre: `net_diag`, `fleet_alert`, credencial por dispositivo nem
> limiares por tipo — continuam como especificados abaixo.

## 1. Princípios

1. **Heartbeat não é comando nem evento de fluxo.** Vivacidade é telemetria
   de alta frequência: um evento por batida inflaria a série imutável sem
   agregar auditoria (mesmo critério de `device-lifecycle.md` §8.2 — refresh
   "não gera evento por volume"). O heartbeat vive no **plano de
   autenticação** (`/v1/devices/self/*`, §3), autenticado pelo
   `device_token`, e só transições de estado de alcançabilidade e relatórios
   de diagnóstico viram eventos (§6, §8.2).
2. **O tempo verdadeiro é o instante de recebimento do servidor.** O
   servidor registra `last_seen_at = server_timestamp` de cada batida;
   `occurred_at` do cliente é informativo (envelope §1, taxonomia §1) e
   serve apenas ao diagnóstico de relógio do aparelho (§8.1).
3. **Silêncio não é prova de falha — contexto decide.** O app é
   offline-first (ADR §5) e a cobertura no território é irregular por
   desenho de operação. A ausência de batida só vira alerta quando excede o
   limiar **do contexto declarado** do dispositivo (`coverage_class` +
   janela operacional, §4) ou o teto absoluto `max_silence` (§5) — dispositivo
   em atrativo sem cobertura não pode acusar offline a cada noite.
4. **Dado insuficiente é resultado declarado.** Dispositivo que nunca
   bateu, sem perfil de site declarado ou sem expectativa de sinal recebe
   `reachability = unknown`/`not_expected` — nunca conta como `online`,
   nunca como `offline` (mesmo critério de
   [`data-quality.md`](./data-quality.md) §1.2).
5. **Vivacidade é ortogonal ao estado físico e à credencial.** Um tablet
   `active` com token `paired` pode estar `offline`; um `paired` em
   `maintenance` pode bater normalmente — os três eixos
   (`device.state`, `pairing.status`, `reachability`) se cruzam sem se
   confundir (`device-lifecycle.md` §3).
6. **Periférico reporta pelo hospedeiro.** Impressora e leitor QR não têm
   credencial de API (`device-lifecycle.md` §2): sua vivacidade é
   **mediada** — o tablet hospedeiro declara o status no próprio heartbeat
   (§3.1). Câmera segue o protocolo de mídia (`BLOCKED`, epic #10) e
   roteador não se autorreporta — é inferido por correlação (§8.3).
7. **Alerta de frota é governança, não fluxo turístico.** `fleet_alert`
   abre por transição para `offline` e fecha por `back_online` ou mudança de
   expectativa — deduplicado, auditado, sem PII. Nunca fecha sessão, nunca
   altera dado de visita, nunca dispara ação remota no aparelho.

## 2. Canal de vivacidade por tipo de dispositivo (sobre o inventário #108)

O inventário fixa os tipos da frota; a credencial (`device-lifecycle.md` §2)
fixa quem pode falar com a API. O canal de vivacidade deriva dos dois:

| `type` (inventário) | Credencial | Canal de vivacidade | Base de alcançabilidade |
|---|---|---|---|
| `tablet` | `operador` | **self** — `POST /v1/devices/self/heartbeat` (§3) | Última batida recebida |
| `tv_display` | `display_tv` | **self** — mesmo endpoint | Última batida recebida |
| `thermal_printer` | — | **mediado** — `peripherals[]` no heartbeat do tablet hospedeiro (§3.1) | Último `status` declarado pelo host |
| `qr_reader` | — | **mediado** — idem | Último `status` declarado pelo host |
| `camera` | — | **fora desta spec** — vivacidade do publisher de mídia é do media gateway (epic #10, `BLOCKED` até D2/D3) | — |
| `router` | — | **inferido** — não bate; diagnosticado pela correlação de silêncio do site e por probes dos clientes atrás dele (§8.3) | — |
| `other` | — | **não monitorado por padrão** — se credenciável por revisão futura, herda regra do tipo equivalente; caso contrário `not_expected` | — |

A expectativa de sinal só existe para dispositivo `state = active` **e**
`pairing.status = paired`: `planned`, `registered`, `maintenance`, `lost` e
`retired` são `not_expected` — `lost`/`retired` já são eventos explícitos
(`device-lifecycle.md` §7.5–§7.6) e aparelho em estoque não deve alarmar.

## 3. `POST /v1/devices/self/heartbeat` — endpoint de vivacidade

Endpoint do **plano de autenticação** — fora do envelope de comandos pelos
mesmos motivos do §8 de `device-lifecycle.md`: frequência (uma batida por
intervalo por dispositivo tornaria dedup/envelope custo dominante) e
circularidade (vivacidade do token não é efeito de domínio). Autenticação =
`device_token` bearer; o `device_id` é o do token — não vai no corpo e não
pode divergir (sem análogo ao `403` de envelope; identidade vem do
transporte).

### 3.1 Payload (request)

```json
{
  "schema_version": "1.0.0",
  "occurred_at": "2026-11-21T14:00:00Z",
  "app_version": "2.2.0",
  "os_version": "Android 10",
  "uptime_sec": 4320,
  "battery": {"percent": 87, "charging": true},
  "connectivity": {"kind": "wifi", "rssi_dbm": -62, "carrier": null},
  "pending_outbox_count": 0,
  "session_id": "ses_synth01",
  "peripherals": [
    {"peripheral_ref": "printer-termica-sint-01", "kind": "thermal_printer",
     "status": "ok", "detail": null},
    {"peripheral_ref": "qr-reader-sint-01", "kind": "qr_reader",
     "status": "degraded", "detail": "leitura intermitente"}
  ]
}
```

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `schema_version` | SemVer | sim | Do contrato desta spec; major incompatível → `400` |
| `occurred_at` | RFC 3339 | sim | Relógio do cliente — informativo (§1.2); divergência >`PT5M` do `server_timestamp` entra no diagnóstico de relógio (§8.1), nunca na alcançabilidade |
| `app_version` / `os_version` | string \| null | não | Alimenta `device.os_version`/`app_version` do inventário quando divergir — reconciliação barata sem `device.update` |
| `uptime_sec` | integer ≥0 | não | Tempo desde boot do serviço/app — separa "aparelho ligado e mudo" de "aparelho desligado" na correlação §8.3 |
| `battery.percent` / `battery.charging` | int 0–100 / bool | não | Alerta de bateria fraca é finding do Hub (§12), não evento |
| `connectivity.kind` | enum | sim | `wifi` \| `cellular` \| `ethernet` \| `none` \| `unknown` — o meio pelo qual a batida saiu; `none` só é válido em relatório atrasado (§3.3) |
| `connectivity.rssi_dbm` / `carrier` | int / string \| null | não | Diagnóstico de rede (§8.1); `carrier` sem identificador pessoal |
| `pending_outbox_count` | integer ≥0 | sim | Fila local de comandos `pendente`/`pendente de confirmação` (ADR §5 F1–F6) — **sinal de backlog de dados**, não de falha de batida; alimenta o painel de sincronização pendente |
| `session_id` | string \| null | condicional | Sessão de monitoramento aberta no momento da batida — contexto de "em operação"; `null` fora de turno |
| `peripherals[]` | array | não | §3.1.1 — vivacidade mediada; omitido/vazio quando o host não tem periférico inventariado |

#### 3.1.1 `peripherals[]` — vivacidade mediada

| Campo | Regra |
|---|---|
| `peripheral_ref` | `device_id` do inventário do periférico — o host declara vínculo, o servidor valida `place_id` compatível (host e periférico no mesmo atrativo; divergência é finding, não rejeição) |
| `kind` | `thermal_printer` \| `qr_reader` — enum do inventário restrito aos tipos mediados |
| `status` | `ok` \| `degraded` \| `unreachable` \| `unknown` — percepção do host **na janela desde a batida anterior**; `unknown` = host não sonda aquele periférico |
| `detail` | Texto técnico curto (≤120 chars, sem PII) — ex.: `"papel acabando"`, `"BT desconectado"` |

Regras do canal mediado:

- Um periférico é reportável por **exatamente um host** — o tablet pareado no
  mesmo `place_id` que o sonda. Dois hosts declarando o mesmo
  `peripheral_ref` geram finding de inconsistência (§12), não conflito.
- `unreachable` por **≥3 batidas consecutivas** do host transiciona o
  periférico para `offline` (§5–§6); `ok`/`degraded` retorna a `online`.
- Periférico **não** tem `max_silence` próprio: sua alcançabilidade morre
  com a do host — host `offline`/`unknown` rebaixa periféricos a `unknown`
  (o host não fala por eles), nunca a `offline`.

### 3.2 Resposta e cadência

Resposta `200`:

```json
{
  "server_timestamp": "2026-11-21T14:00:01Z",
  "next_heartbeat_in": 60,
  "flags": {
    "token_expires_at": "2026-11-21T20:00:00Z",
    "force_resync": false
  }
}
```

| Campo | Regra |
|---|---|
| `server_timestamp` | Única fonte autoritativa de tempo — o cliente corrige o relógio local de referência (drift >`PT5M` vira `clock_skew` no diagnóstico §8.1) |
| `next_heartbeat_in` | Segundos até a próxima batida **dita pelo servidor** — cadência ajustável sem redeploy; o cliente aplica jitter ±10% para dessincronizar a frota |
| `flags.token_expires_at` | Expiração do access token vigente — lembrete de refresh (§8.2 de `device-lifecycle.md`); heartbeat **não** estende TTL do token |
| `flags.force_resync` | `true` instrui o cliente a um ciclo completo de reconciliação (F4) — ex.: após mudança de `place_id`/`role` ou perda de estado do servidor |

**Intervalo padrão:** `60s` para `tablet` e `tv_display` — coerente com o
baseline (sync 30s sob demanda + sync-down 60s,
`lib/services/sync_service.dart`, `place_provider.dart`) e barato o bastante
para 4G/rota compartilhada. `next_heartbeat_in` é a palavra final por
resposta; o padrão vale quando o servidor não declara outro valor.

### 3.3 Falhas e limites

| Situação | Regra |
|---|---|
| Sem conectividade | A batida **não sai** — é o comportamento F1; o app registra `last_attempt_at` local e continua operando (offline é modo normal, §1.3). Falha de heartbeat nunca bloqueia coleta nem aparece como erro ao operador |
| Credencial inválida/revogada | `401 DEVICE_CREDENTIAL_REVOKED` — mesmo código de `device-lifecycle.md` §6; o cliente para de bater e sinaliza "sem pareamento" (projeção `self`) |
| Payload malformado | `400` estruturado — batida ruim **não** conta como sinal: `last_seen_at` só move em `200` |
| Batida duplicada/atrasada | Naturalmente idempotente — o servidor guarda apenas `max(received_at)`; reenvio de batida antiga após reconexão é aceito e descartado (`occurred_at` alimenta diagnóstico de fila, §8.1) |
| Rate limit | Acima de 4× o intervalo declarado → `429` com `next_heartbeat_in` corrigido; excesso sustentado é finding de cliente defeituoso (§12), nunca motivo para suspender o alerta |

## 4. Expectativa de sinal — `site_profile` e janela operacional

A alcançabilidade só é calculável contra uma **expectativa declarada** —
insumo operacional versionado, mesmo estatuto do `operating_calendar` de
[`data-quality.md`](./data-quality.md) §3.1 (referenciado, não especificado
aqui; entra com o catálogo operacional):

| Campo do `site_profile` | Valores | Efeito |
|---|---|---|
| `coverage_class` | `continuous` \| `intermittent` \| `none` | Classe de conectividade **declarada** do atrativo/site — roteador 4G dedicado, sinal de operadora ocasional, ou nenhuma cobertura (padrão do Jalapão profundo) |
| `operating_window` | Janelas civis por dia (BRT, [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)) | Período em que se espera o dispositivo ligado — fora dela, silêncio é `not_expected` |

Regras:

1. Site sem `site_profile` declarado → `coverage_class = intermittent` e
   janela integral 00:00–24:00 (conservador: assume alguma cobertura e
   espera sinal sempre — pior caso alerta mais, nunca menos).
2. A avaliação de silêncio só corre **dentro da `operating_window`**
   (exceto `max_silence`, §5): TV desligada às 3h da manhã não degrada.
3. `coverage_class = none` zera `warn_after`/`offline_after` — só
   `max_silence` vigora: sem cobertura declarada, toda batida é
   oportunística e a única falha detectável é "nunca voltou".
4. `coverage_class` é declaração humana, não medição — divergência entre
   classe declarada e padrão observado (site `none` batendo toda hora) é
   finding de perfil (§12), não erro.

## 5. Limiares de indisponibilidade por tipo de dispositivo (aceite)

Tabela normativa — limiares **explícitos** por tipo e por contexto.
`warn_after`/`offline_after` medem silêncio desde a última batida válida
dentro da `operating_window`; `max_silence` mede silêncio absoluto,
independente de contexto, janela ou cobertura. `—` = limiar não aplicável
naquele contexto.

| `type` | Contexto | `warn_after` → `degraded` | `offline_after` → `offline` | `max_silence` → `offline` |
|---|---|---|---|---|
| `tablet` | `continuous` | 5 min (5× intervalo) | 15 min | 26 h |
| `tablet` | `intermittent` | 30 min | 2 h | 26 h |
| `tablet` | `none` | — | — | 26 h |
| `tv_display` | `continuous` | 5 min | 10 min | 12 h |
| `tv_display` | `intermittent` | 20 min | 1 h | 12 h |
| `tv_display` | `none` | — | — | 12 h |
| `thermal_printer` | mediado | 1ª batida `degraded`/`unreachable` do host | 3 batidas consecutivas `unreachable` | — (rebaixa a `unknown` com o host, §3.1.1) |
| `qr_reader` | mediado | idem | idem | — |
| `camera` | — | — | — | — fora desta spec (epic #10, `BLOCKED`) |
| `router` | inferido | — | `site.unreachable` (§8.3) | — |
| `other` | — | — | — | — `not_expected` por padrão (§2) |

Justificativa dos valores:

- **`tablet` `offline_after` 15 min `continuous`:** um turno de coleta sem
  sincronização por >15 min em site com roteador dedicado já é anomalia —
  tempo de o operador conferir o app antes de perder o turno (F6).
- **`tablet` `max_silence` 26 h:** um dia operacional (≈10 h) + retorno à
  base + margem — dispositivo em uso deve "dar notícia" pelo menos uma vez
  por dia operacional quando volta à cobertura; 26 h cobre fuso do dia
  seguinte sem exigir precisão de horário.
- **`tv_display` mais apertado que `tablet`:** a TV é alimentada por rede
  elétrica, sempre ligada na janela e tem o feed público como função —
  silêncio de 10 min com cobertura contínua já quebra a exibição ao vivo.
- **`tv_display` `max_silence` 12 h:** TV pode ser desligada ao fim do dia —
  o teto cobre "deveria estar ligada amanhã de manhã" sem alarmar à noite.
- **Periférico por batidas, não por relógio:** o host é o relógio — três
  `unreachable` seguidos significam ~3 min de falha persistente sob a
  cadência padrão, robusto a jitter e a batida perdida isolada.
- **`unknown` nunca vira alerta:** dispositivo recém-pareado, `not_expected`
  ou host mudo permanece `unknown` — dado ausente declarado (§1.4).

Limiares são **parâmetros de configuração** do plano de alerta —
versionáveis, ajustáveis por revisão desta spec; os valores acima são os
defaults da v1.

## 6. Estados derivados de alcançabilidade

`reachability` é **projeção derivada** — função determinística de
`last_seen_at` (ou `peripherals[].status` mediado), do contexto §4 e dos
limiares §5. Nunca é editada à mão e nunca escreve em `device.state`:

```text
not_expected ──▶ unknown ──▶ online ⇄ degraded ⇄ offline
     ▲              │           ▲         │          │
     │              │           └─────────┴──────────┘  batida válida
     │              │                                  recebida
     └──────────────┴── device.state muda para
        registered/maintenance/lost/retired
        ou pairing.status deixa de ser paired
```

| Estado | Definição | Evento na transição |
|---|---|---|
| `not_expected` | `state`/`pairing` sem expectativa de sinal (§2) | — nenhum |
| `unknown` | Nunca bateu, ou host mediador mudo, ou perfil insuficiente | — nenhum (dado ausente declarado) |
| `online` | Última batida ≤ `warn_after` (ou host declara `ok`/`degraded`) | — nenhum |
| `degraded` | Silêncio > `warn_after` e ≤ `offline_after`, dentro do contexto | — nenhum (ruído — só observável na projeção) |
| `offline` | Silêncio > `offline_after`, **ou** > `max_silence` em qualquer contexto | **`device.offline_detected`** → abre `fleet_alert` (§7) |
| `offline → online` | Batida válida recebida após `offline` | **`device.back_online`** → resolve o `fleet_alert` aberto |

Eventos só nas fronteiras `offline` e `back_online` — `degraded` é
observável na projeção §9 sem gerar evento (sensibilidade alta vira fadiga
de alerta; o limiar `warn_after` existe para a tela, não para a trilha).

## 7. Alerta de offline — `fleet_alert`

Objeto operacional (classe `operacional`, matriz §2) aberto pela transição
para `offline` e consumido pelo Hub do `coordenador`:

| Campo | Regra |
|---|---|
| `alert_ref` | ID opaco (`fal_*`) — âncora de dedup e de resolução |
| `device_id` | Dispositivo `offline`; periféricos alertam pelo próprio `device_id` com `via_device_id` do host |
| `via_device_id` | Host mediador, quando `type` mediado; `null` em self-report |
| `kind` | `device_offline` \| `peripheral_offline` \| `site_unreachable` |
| `opened_at` / `last_seen_at` | `server_timestamp` da transição / última batida válida |
| `context` | `coverage_class` + limiar violado — o porquê auditável do alerta |
| `acknowledged_by` / `acknowledged_at` | `coordenador`/`admin` que cientificou — **ciência não resolve**: quem resolve é `back_online` ou mudança de expectativa |
| `resolved_at` / `resolution` | `recovered` (batida voltou) \| `state_change` (device saiu de `active`/`paired`) \| `context_change` (`site_profile` reclassificado) |

Regras:

- **Dedup:** no máximo um `fleet_alert` **aberto** por `device_id + kind` —
  nova transição `offline` com alerta aberto só atualiza `context`.
- **`site_unreachable` agrega:** quando a correlação §8.3 atribui o silêncio
  ao site/backhaul, abre-se **um** alerta `kind=site_unreachable` (âncora no
  `site`/`place_id`) em vez de N alertas por dispositivo — os dispositivos
  afetados aparecem como `affected_devices[]`.
- **Severidade fixa `warn`:** offline de frota é prioridade operacional,
  não incidente de segurança nem de campo — `incident_event` (taxonomia §2.6)
  só se o humano abrir ocorrência a partir do alerta.
- **Nenhuma automação além do alerta:** a spec não dispara comando remoto,
  revogação, bloqueio ou mensagem ao operador — diagnóstico e ação são
  humanos (§8); `device.report_lost`/`device.revoke` seguem os verbos já
  especificados.

## 8. Diagnóstico de rede

Três níveis: campo passivo em toda batida, relatório ativo sob demanda e
correlação de silêncio no servidor.

### 8.1 Campos passivos do heartbeat

`connectivity.kind`/`rssi_dbm`/`carrier`, `occurred_at × server_timestamp`
(drift de relógio), `pending_outbox_count` e `uptime_sec` compõem o quadro
mínimo por dispositivo — série temporal na projeção §9, nunca no payload de
fluxo turístico. `pending_outbox_count > 0` sustentado com `online` é o
sinal canônico de **dado preso** (F6) — distinto de `offline`: o aparelho
fala, mas o servidor ainda não confirmou o que foi coletado.

### 8.2 Relatório `net_diag` — `POST /v1/devices/self/net_diag`

Relatório de baixa frequência, emitido pelo app (a) automaticamente ao
recuperar conectividade após falha sustentada ≥3 tentativas e (b) quando o
operador aciona "diagnosticar rede" na UI. Autenticação = `device_token`;
rate limit severo (≤6/h por dispositivo) porque não é batida.

```json
{
  "occurred_at": "2026-11-21T15:10:00Z",
  "trigger": "auto_recovery",
  "probes": [
    {"target": "api_base", "result": "ok", "latency_ms": 210},
    {"target": "dns", "result": "ok", "latency_ms": 45},
    {"target": "gateway", "result": "ok", "latency_ms": 12},
    {"target": "ntp", "result": "timeout", "latency_ms": null}
  ]
}
```

| Campo | Regra |
|---|---|
| `trigger` | `auto_recovery` \| `operator_request` \| `server_request` (futuro — Hub solicita diagnóstico, §16) |
| `probes[].target` | `api_base` (health do endpoint de heartbeat) \| `dns` \| `gateway` (roteador local — o `router` do inventário quando declarado) \| `ntp` |
| `probes[].result` | `ok` \| `timeout` \| `dns_error` \| `tls_error` \| `http_5xx` \| `unreachable` |
| `probes[].latency_ms` | `null` quando `result` ≠ `ok` |

Cada relatório aceito emite **`device.net_diag_reported`** (volume baixo,
auditável) — é a trilha que separa "aparelho caiu" de "rede caiu":

| Assinatura de probes | Interpretação operacional |
|---|---|
| `gateway` ok + `dns`/`api_base` falham | Backhaul do site fora — suspeita `site.unreachable` (§8.3) |
| `gateway` falha | Roteador local/rede Wi-Fi do atrativo — o `router` do inventário é o suspeito |
| `dns` falha + `api_base` ok por IP | DNS do enlace — configuração, não queda |
| `api_base` `tls_error`/`http_5xx` | Backend/proxy — suspeita de indisponibilidade do serviço, não da frota |

### 8.3 Correlação de silêncio — dispositivo × site × backend

O servidor classifica silêncios simultâneos **antes** de abrir alertas
individuais — evita N alarmes para uma causa só e distingue as três falhas:

| Padrão observado | Classificação | Efeito |
|---|---|---|
| Um dispositivo `offline`; demais do mesmo site `online` | Falha do **dispositivo** | `fleet_alert` `device_offline` normal (§7) |
| **Todos** os esperados de um `place_id`/`site` `offline` na mesma janela de avaliação | Falha de **site/backhaul** | Um `fleet_alert` `site_unreachable` com `affected_devices[]`; evento **`site.unreachable`**; alertas individuais são suprimidos enquanto o de site estiver aberto |
| Frota inteira (todos os sites) sem batida na mesma janela, ou `net_diag` reportando `api_base` `http_5xx`/`tls_error` em múltiplos sites | Suspeita de **backend/monitoramento** | Nenhum `fleet_alert` de frota — o incidente é do plano de monitoramento (observabilidade do backend, tarefa 14.4); registrar finding e escalonar fora desta spec |
| Dispositivo volta a bater sozinho | Recuperação espontânea | `device.back_online` + resolução `recovered`; `site_unreachable` resolve quando ≥1 dispositivo do site volta |

Regra de ouro: **o alerta aponta para a causa classificada** — aparelho,
site ou serviço. O `net_diag` mais recente e a distribuição de silêncio são
a evidência exibida no Hub.

## 9. Consultas

| Consulta | Uso | Autorização |
|---|---|---|
| `GET /v1/devices/self/liveness` | Projeção `self`: `reachability`, `last_seen_at`, `next_heartbeat_in` — o app exibe "visível à coordenação" | `device_token` |
| `GET /v1/fleet/liveness?place_id={p}&reachability={r}` | Quadro da frota por atrativo/estado — painel do Hub | `coordenador`/`admin` |
| `GET /v1/fleet/alerts?state=open` | Alertas abertos (§7) — fila de trabalho da coordenação | `coordenador`/`admin` |
| `GET /v1/devices/{device_id}/liveness` | Detalhe: série recente de batidas, `net_diag` e contexto aplicado | `coordenador`/`admin` |
| `GET /v1/devices/{device_id}/net_diag` | Relatórios de diagnóstico do dispositivo | `coordenador`/`admin` |

## 10. Projeções por audiência

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional (Hub — `coordenador`/`admin`) | Liveness completo, `fleet_alert`, `net_diag`, campos passivos | — |
| `self` — token holder (tablet/TV) | Projeção `self` de liveness + `flags` do heartbeat | Qualquer outro dispositivo, alertas, `net_diag` de terceiros |
| Pública (TV/QR/PWA) | **nada** — saúde de frota não é conteúdo público | tudo |
| Pesquisa | **nada** — vivacidade de frota não é dado de pesquisa; `device_id` é excluído de exportações (taxonomia §1, `device-lifecycle.md` §10) | tudo |

## 11. Autorização (matriz linha `devices` + §5)

| Papel | `heartbeat`/`net_diag` | `liveness`/`alerts` leitura | `fleet_alert` acknowledge |
|---|---|---|---|
| `operador` (device token) | **self** apenas | projeção `self` | — |
| `display_tv` (device token) | **self** apenas | projeção `self` | — |
| `coordenador` | — | R(ter) — T9 | sim (ter) |
| `admin` | — | A(ter) | sim (ter) |
| `gerente`, `pesquisador`, `agencia_guia`, `turista` | — | — | — |

Casos negativos:

| # | Caso proibido | Rejeição |
|---|---|---|
| H-N1 | Token de dispositivo batendo por outro `device_id` | Impossível por construção — identidade vem do token (`/self`), corpo não carrega `device_id` |
| H-N2 | Token revogado/perdido apresentando batida | `401 DEVICE_CREDENTIAL_REVOKED` — device-lifecycle §6; a batida não move `last_seen_at` |
| H-N3 | Papel sem escopo lendo frota/alertas (`gerente`, `turista`, …) | `403 FORBIDDEN_SCOPE` — deny-by-default (N8, T8) |
| H-N4 | `peripherals[]` declarando `kind` não mediado ou `peripheral_ref` fora do inventário | Campo ignorado + finding de inconsistência (§12) — batida em si permanece válida |
| H-N5 | `net_diag` acima do rate limit | `429` — relatório é diagnóstico, não batida |

## 12. Auditoria e findings

| Registro | Quando | Conteúdo mínimo |
|---|---|---|
| `device.offline_detected` | Transição → `offline` (§6) | `device_id`, `via_device_id`, `server_timestamp`, `last_seen_at`, `context` (coverage/limiar), `alert_ref` |
| `device.back_online` | `offline` → `online` | `device_id`, `server_timestamp`, `silence_duration`, `alert_ref` resolvido |
| `site.unreachable` | Correlação de site (§8.3) | `place_id`/`site`, `affected_devices[]`, janela de avaliação |
| `device.net_diag_reported` | `net_diag` aceito | `device_id`, `trigger`, `probes[]` completos |
| Findings de inconsistência | `peripheral_ref` duplicado entre hosts, `kind` inválido, batida em excesso sustentada, `site_profile` divergente do padrão observado | `device_id`, motivo, evidência — finding não é alerta nem evento de fluxo |

Sem segredo em nenhum registro: batidas, relatórios e eventos nunca contêm
token, código, `token_ref` material ou PII — `connectivity.carrier` sem
identificador pessoal, `detail` de periférico curto e técnico (§3.1.1).

## 13. Modo legado — baseline PocketBase (sem heartbeat)

O app observado (`a6d9bfe`+) **não tem heartbeat**: o `SyncService` roda a
cada 30 s mas só transmite quando há registros pendentes
(`lib/services/sync_service.dart` §`syncAll`), e o sync-down do provider
roda a 60 s. Um tablet em campo **sem dados novos é silencioso** — hoje não
existe como distinguir "tudo bem, nada a enviar" de "aparelho fora do ar".

Consequência declarada: até a API v1 existir, `reachability` da frota é
`unknown` para todo o inventário — degradação explícita (§1.4), nunca
inferida de tráfego de sync, que por desenho é sob demanda.

## 14. Salvaguardas verificáveis

| # | Regra | Onde |
|---|---|---|
| S1 | Heartbeat não é comando/evento — plano de autenticação, sem efeito de domínio, sem evento por batida | §1.1, §3 |
| S2 | Identidade pelo token (`/self`) — corpo sem `device_id`, sem divergência possível | §3, §11 H-N1 |
| S3 | Contexto declarado governa alerta — `coverage_class`/`operating_window` + `max_silence`; silêncio esperado não alarme | §4–§5 |
| S4 | `unknown`/`not_expected` declarados — ausência de dado nunca vira `online` nem `offline` | §1.4, §5–§6 |
| S5 | Três eixos ortogonais — `reachability` não escreve `device.state` nem `pairing.status` | §1.5, §6 |
| S6 | Um alerta aberto por `device_id+kind`; `site_unreachable` agrega a causa | §7, §8.3 |
| S7 | Sem PII, sem segredo, sem ação remota — alerta é informação para humano | §1.7, §7, §12 |
| S8 | Modo legado declarado `unknown` — nenhuma alcançabilidade é inventada do sync sob demanda | §13 |

## 15. Plano de validação

1. Revisão doc: links locais resolvidos; estrutura no padrão dos contratos
   (`device-lifecycle.md`, `data-quality.md`); zero artefato executável novo
   (mudança exclusivamente documental, path `docs/contracts/` no escopo da
   #109).
2. Cobertura do aceite #109: **payload e intervalo definidos sobre o
   inventário** — §2 mapeia cada `type` do enum do inventário a um canal e
   §3 fixa payload/cadência; **limiares explícitos por tipo de dispositivo**
   — §5 tabela normativa por `type` × contexto, com `warn_after`,
   `offline_after` e `max_silence`.
3. Revisão cruzada: credenciáveis × mediados contra `device-lifecycle.md`
   §2/§9 (`/self`); ortogonalidade `state`/`pairing`/`reachability` contra
   §3 do mesmo doc; campos comuns contra taxonomia §1 e envelope §1–§3;
   offline-first/F1–F7 contra ADR §5; autorização contra matriz linha
   `devices` (T9) e casos negativos N8/N10.
4. Registro de divergência: nenhuma — `DEVICE_INVENTORY.md` §8 já previa
   "endpoints de heartbeat futuros" e `device-lifecycle.md` §16 reservava
   esta tarefa; o enum do inventário cobre todos os tipos sem lacuna.
5. Conferência da tabela §5 item a item: cada tipo tem canal (§2), limiar
   ou justificativa de ausência (`—`), e transição mapeada em §6.

## 16. Fora de escopo

- Implementação de endpoint, scheduler de avaliação de silêncio, UI do Hub
  ou qualquer código — autorização de implementação é a decisão D-E da ADR
  (pendente) + scaffold ausente (decomposição §14.3, gap #116).
- `site_profile` e `operating_calendar` como recursos — insumos declarados
  referenciados aqui; catálogo operacional é trabalho próprio (mesmo
  estatuto que `data-quality.md` §10).
- Vivacidade de `camera`/media gateway — `BLOCKED` até o protocolo de
  privacidade 10.1 e decisões D2/D3 (epic #10).
- Canal de entrega do alerta (push, e-mail, webhook, painel) e
  `server_request` de `net_diag` sob demanda — decisão de
  observabilidade (tarefa 14.4 — `OBSERVABILITY_PLAN.md`).
- Ações remotas sobre o dispositivo (bloqueio, wipe, comando) — não existe
  verbo de atuação remota nesta spec; perda/comprometimento seguem
  `device.report_lost`/`device.revoke` de `device-lifecycle.md`.
- Qualidade do **dado** (`time.ingest_lag`, backlog de eventos) —
  [`data-quality.md`](./data-quality.md) (#99); aqui se mede a saúde do
  **aparelho**.
- Política OTA e inventário físico — tarefas 14.5 e 14.1 (#108 entregue;
  cadastro real `#manual`).
- Cartografia/DRP — domínio separado.

**Adendo à taxonomia:** `events/README.md` (#97) registra os tipos de
evento de monitoramento e `device-lifecycle.md` adicionou as famílias
`device`/`pairing_code`. Esta spec acrescenta à família `device` os tipos
`device.offline_detected`, `device.back_online` e
`device.net_diag_reported`, e introduz a entidade `site` com
`site.unreachable` — governança de frota, não evento de fluxo turístico;
formalização no registro da taxonomia fica para a revisão da #109, mesmo
procedimento dos adendos anteriores.

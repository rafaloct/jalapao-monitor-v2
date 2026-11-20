# Contrato canônico — provisionamento e ciclo de vida de dispositivos

- **Status:** `PROPOSED` — recorte do epic
  [#13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13) (tarefa 13.2 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#106](https://github.com/rafaloct/jalapao-monitor-v2/issues/106).
- **Escopo:** as entidades **`device`**, **`pairing_code`** e **`device_token`**,
  os comandos `device.register`, `device.update`, `device.activate`,
  `device.suspend`, `device.report_lost`, `device.retire`, `device.reassign`,
  `device.correct`, `pairing_code.issue` e `device.revoke`, os endpoints de
  plano de autenticação `POST /v1/device_auth/pair` e
  `POST /v1/device_auth/refresh`, as consultas, projeções e a **auditoria de
  provisionamento/revogação** — operacionalizando o §5 da matriz de acesso.
  Cobre **monitoramento turístico** apenas.
- **Depende de:** matriz de acesso e modelo de provisionamento **aprovados**
  (ata na #13, [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md)
  §3 linha `devices` e §5), ADR 0001 aprovada (ata na #2 — a autorização de
  **implementação** D-E permanece pendente: este documento é especificação,
  nenhuma API implementada), envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída),
  taxonomia de eventos em [`events/README.md`](./events/README.md) (#97) e
  inventário de dispositivos em
  [`../operations/DEVICE_INVENTORY.md`](../operations/DEVICE_INVENTORY.md)
  (#108) — o registro versionado espelha o ciclo de vida aqui especificado
  (§14).
- **Exemplos:** payloads inline — identificadores **sintéticos**.
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Duas famílias de credencial — nada embarcado concede privilégio

O modelo aprovado na ata da #13 (matriz §5) separa dois planos de identidade:

| Família | Quem usa | O que é | Onde vive |
|---|---|---|---|
| `device_token` | Estações de campo: tablet do `operador`, `display_tv` | Credencial de **dispositivo**, emitida por pareamento, vinculada a `device_id + papel + atrativo`, vida curta e revogável | Este contrato |
| `user_session` | `gerente`, `coordenador`, `pesquisador`, `admin` | Credencial de **conta pessoal** individual no backend; MFA avaliável para `admin`/`coordenador` (D6) | Matriz §5.5 — referenciada, não especificada aqui |

Regras centrais (matriz §5):

1. **Nenhuma credencial embarcada no app concede privilégio.** O APK não
   carrega segredo, token ou PIN válido — o único material sensível no
   cliente é o `device_token` emitido pelo servidor, curto e revogável
   (risco R1 do baseline, resolvido na #24 —
   [`../security/CREDENTIAL_TRANSITION.md`](../security/CREDENTIAL_TRANSITION.md)).
2. **Sem conta compartilhada.** O `operador` de campo **não tem conta
   pessoal**: a estação é o tablet pareado (matriz §1 — "tablet cadastrado,
   1 atrativo por sessão"). O `device_token` **é** a identidade operacional;
   comandos emitidos por ele carregam `actor_id` do principal do
   dispositivo e `device_id` do envelope — o servidor valida que o token
   apresentado corresponde a ambos.
3. **Credencial vazada revoga-se sem redistribuir app.** Rotação e revogação
   são operações de servidor (§6, §7.9); nada no cliente precisa mudar.

## 2. Dispositivos credenciáveis

O inventário (#108) registra a frota física; este contrato define quais
tipos recebem credencial de API e com qual papel:

| `type` (inventário) | Credencial? | `role` do token | Escopo do token |
|---|---|---|---|
| `tablet` | sim | `operador` | `place_id` vinculado — 1 atrativo por pareamento (matriz §1) |
| `tv_display` | sim | `display_tv` | `place_id` vinculado — somente feed público agregado (THREAT_MODEL §3.3) |
| `thermal_printer` | **não** | — | Nunca cliente direto da API (THREAT_MODEL §3.4-E): impressão é mediada pelo tablet pareado; aparece nos eventos como `printer_ref` do tablet |
| `qr_reader` | **não** nesta revisão | — | Periférico de entrada mediado pelo tablet; se um leitor autônomo virar cliente de API, entra por revisão deste contrato |
| `camera` | não aqui | — | Publisher do media gateway tem credencial própria do protocolo de mídia (epic #10, `BLOCKED` até D2/D3) — fora deste contrato |
| `router`, `other` | **não** | — | Sem credencial de API |

Dispositivo de tipo não credenciável rejeita `pairing_code.issue` com
`DEVICE_TYPE_NOT_CREDENTIABLE` (422) — credencial só existe onde a matriz
prevê consumo de API.

## 3. Ciclo de vida — estado físico × estado de credencial

Dois eixos ortogonais, espelhados pelo inventário (`DEVICE_INVENTORY.md` §4):

```text
state (físico-operacional):
  planned* ──▶ registered ──▶ active ◀──▶ maintenance
                   │            │             │
                   └────────────┴─────┬───────┘
                                     ▼
                     lost (extravio) · retired (baixa, terminal)

pairing.status (credencial — por geração):
  none ──▶ pending ──▶ paired ──▶ revoked
    ▲        │  ▲                    │
    │        │  └──────────┬─────────┘
    │        │             └── pairing_code.issue (nova geração;
    │        │                 de none/pending/revoked → pending —
    │        │                 paired exige device.revoke antes, §7.8)
    └── pairing_code.expired (pending → none)
```

\* `planned` existe no inventário (planejamento pré-aquisição); o recurso
`device` do backend nasce em `registered` — não há o que provisionar em um
aparelho que ainda não existe.

- **Geração de credencial:** cada `pairing_code.issue` bem-sucedido abre uma
  geração (`pair_generation` incrementa a cada `device.paired`). `revoked` é
  terminal **por geração**, não por dispositivo: `pairing_code.issue` sobre
  `none`, `pending` (código vigente vira `superseded`) ou `revoked` move a
  credencial a `pending`, sem apagar a trilha da anterior. Re-pareamento de
  dispositivo `paired` exige `device.revoke` explícito primeiro (§7.8) —
  toda troca de credencial nasce de uma revogação auditada.
- **`pending → none` por expiração:** código não resgatado dentro do TTL
  expira (`pairing_code.expired`) e a geração morre sem credencial.
- **`lost` exige revogação** (matriz §5.4): `device.report_lost` revoga o
  token **atomicamente** no mesmo evento — ver §7.5. Na ordem operacional do
  inventário (§5 do DEVICE_INVENTORY), revogar no backend vem **primeiro**;
  o evento único garante que nenhum `lost` fique com token vivo.
- **`retired` é terminal:** dispositivo baixado não volta nem recebe nova
  geração — `pairing_code.issue`/`device.activate` rejeitam com
  `DEVICE_RETIRED` (409).

## 4. Entidade `device`

Recurso criado por `device.register`; `entity` do envelope de resposta =
`"device"`. Classe de dados: **`admin`** (matriz §2 — credenciais, regras,
inventário técnico; `serial`/`label` são patrimoniais, `notes` é
`pii`-adjacente). Nenhuma projeção pública ou de pesquisa (§10).

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `device_id` | string (`dev_*`) | sim (servidor) | ID opaco e imutável; `entity_id` do envelope; identidade exigida por todo comando do envelope (§1) |
| `type` | enum | sim | `tablet` \| `tv_display` \| `thermal_printer` \| `qr_reader` \| `camera` \| `router` \| `other` — mesmo enum do inventário |
| `role` | enum \| null | condicional | Papel do token: `operador` \| `display_tv`; obrigatório para tipos credenciáveis (`tablet`, `tv_display`), `null` nos demais — §2 |
| `state` | enum | sim (servidor) | `registered` \| `active` \| `maintenance` \| `lost` \| `retired` — §3 |
| `place_id` | string \| null | condicional | Atrativo vinculado — obrigatório em `tablet`/`tv_display` (o token carrega este escopo); `null` exige `site` |
| `site` | string \| null | condicional | Local livre quando `place_id` é `null` (ex.: `base-operacional`); `null` quando `place_id` preenchido — mesma regra do inventário |
| `owner` | string | sim | Responsável **institucional** (ex.: `UFT`, empreendimento) — nunca pessoa física |
| `label` | string | sim | Nome de exibição humano |
| `make_model` / `serial` | string \| null | não | Identificação patrimonial — classe `admin`, não replicar fora do registro/auditoria |
| `os_version` / `app_version` | string \| null | não | Registrados no pareamento (`client_meta`, §8.1) e por `device.update` |
| `pairing_status` | enum | sim (servidor) | `none` \| `pending` \| `paired` \| `revoked` — §3; leitura espelhada do estado da geração corrente |
| `pair_generation` | integer ≥0 | sim (servidor) | `0` no cadastro; incrementa a cada `device.paired` — âncora de linhagem da credencial na auditoria |
| `token_ref` | string \| null | sim (servidor) | Referência **opaca** ao registro de token vigente — é o valor que o inventário armazena em `pairing.token_ref`. **Nunca** o token, o código ou qualquer material verificável |
| `paired_at` / `revoked_at` | RFC 3339 UTC \| null | sim (servidor) | Timestamps da última transição de credencial |
| `notes` | string \| null | não | Texto livre — `pii`-adjacente; obrigatório se `type=other` |

**Chave natural:** `device_id` — consultável por `GET /v1/devices/{device_id}`
(§9), o que torna `device.pair` reconciliável pós-restart (ADR §4.3).

**Imutáveis por `device.update`:** `device_id`, `type`, `role`,
`place_id`, `state`, `pairing_*`, `token_ref` — mudança de `role`/`place_id`
é `device.reassign` (§7.7, revoga e exige re-pareamento); mudança de estado
é verbo explícito (§7.3–§7.6); credencial nunca é editada.

## 5. Entidade `pairing_code` — segredo de bootstrap

Código único, curto e de uso único emitido por `coordenador`/`admin` para
ligar um `device` à sua primeira (ou nova) credencial — matriz §5.1. É um
**segredo transitório**: fora do instante da revelação, só o hash existe no
servidor.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `code_ref` | string (`pco_*`) | sim (servidor) | ID opaco do registro — `entity_id` do envelope; referências externas usam `code_ref`, nunca o código |
| `device_id` | string | sim | Dispositivo alvo — o resgate só vale para ele |
| `issued_by` | string | sim (servidor) | `actor_id` do emissor (conta `coordenador`/`admin`) — âncora da auditoria |
| `issued_at` / `expires_at` | RFC 3339 UTC | sim (servidor) | `expires_at = issued_at + TTL`; TTL padrão **`PT4H`**, máximo **`PT24H`** (matriz §5.1 "expiração curta") |
| `state` | enum | sim | `issued` \| `revealed` \| `redeemed` \| `expired` \| `superseded` \| `locked` — §5.1 |
| `redeem_attempts` | integer ≥0 | sim (servidor) | Tentativas de resgate falhas; `>= 5` trava o código (`locked`) e gera registro de auditoria — §12 |

### 5.1 Formato, entropia e ciclo de estados

```text
issued ──▶ revealed ──▶ redeemed (uso único — terminal)
   │           │
   │           └────▶ expired (TTL sem resgate)
   ├──▶ expired (TTL sem revelação)
   ├──▶ superseded (novo pairing_code.issue no mesmo device)
   └──▶ locked (5 tentativas falhas de resgate)
```

- **Formato:** 8 caracteres em alfabeto sem ambíguos
  (`23456789ABCDEFGHJKMNPQRSTVWXYZ` — sem `0/O/1/I/L`), exibido como
  `XXXX-XXXX`. 32⁸ ≈ 2⁴⁰ de entropia — não enumerável sob rate limit (§8.1).
- **Uso único:** `redeemed`/`expired`/`superseded`/`locked` nunca resgatam —
  o resgate com código não vigente falha com `PAIRING_CODE_NOT_VIABLE` (422)
  e conta em `redeem_attempts` somente se o código ainda estava viável.
- **Uma geração por vez:** emitir código para `device` com código vigente
  (`issued`/`revealed`) marca o anterior `superseded` atomicamente — nunca
  existem dois códigos válidos para o mesmo `device_id`.
- **Retenção do segredo:** o texto do código é retido pelo servidor somente
  até a **primeira revelação** (`GET /v1/pairing_codes/{code_ref}/reveal`,
  §8.3) ou expiração; depois permanece apenas `H(code)` para validação do
  resgate. O código **nunca** aparece em eventos, auditoria, logs, respostas
  além da revelação única, registro do inventário ou payloads de comando.

## 6. `device_token` — credencial de estação

Par de tokens emitido pelo resgate do código (§8.1) e renovado por refresh
rotativo (matriz §5.3):

| Componente | Regra |
|---|---|
| `access_token` | Opaco, validado server-side a cada request. TTL padrão **`PT8H`** (um turno de campo), máximo `PT24H` (matriz §5.2 "vida curta") |
| `refresh_token` | Rotativo: cada `POST /v1/device_auth/refresh` emite par novo e **invalida o refresh anterior**. TTL deslizante padrão **`P30D`** — dispositivo offline além do TTL precisa de re-pareamento (novo código) |
| Vínculo | `device_id` + `role` + `place_id` congelados na geração; o servidor rejeita comando cujo `actor_id`/`device_id` do envelope divergir do token (`403`, regra do envelope) |
| `token_ref` | ID opaco do registro de token vigente; rota a cada refresh — é o valor exposto a inventário/projeções, nunca o material |
| `token_rotation_seq` | integer, `1` no pareamento, `+1` por refresh — linhagem dentro da `pair_generation` |

**Revogação imediata:** `device.revoke`, `device.report_lost`,
`device.retire`, `device.reassign` e reuse detection invalidam o token no
instante do evento — requests seguintes com o par antigo recebem `401
DEVICE_CREDENTIAL_REVOKED`. A revogação exige validação server-side do
access token (o TTL de `PT8H` **não** é aceito como "janela de tolerância").

**Reuse detection (matriz §5.3 — rotação segura):** refresh token já
invalidado apresentado ao endpoint de refresh é evidência de replay/roubo —
o servidor revoga a geração inteira (access + refresh vigentes) e emite o
evento de segurança `device.token_reuse_detected` (§12), além de responder
`401 TOKEN_REFRESH_REUSED`.

## 7. Comandos (envelope de `monitoring-session.md` §1–§3)

Todos os comandos desta seção seguem o envelope aprovado: `actor_id` =
conta do `coordenador`/`admin` executor (família `user_session`), `device_id`
= estação de trabalho de quem emite (Hub/console — ver §11 nota), dedup por
`idempotency_key`, verdade temporal em `server_timestamp`. Eventos aplicados
usam verbo no particípio (`device.register` → `device.registered`).

### 7.1 `device.register` — cadastrar dispositivo

```json
"payload": {
  "type": "tablet",
  "role": "operador",
  "place_id": "plc_synth01",
  "site": null,
  "owner": "UFT — projeto",
  "label": "Tablet Fervedouro 01",
  "make_model": "Samsung SM-T835",
  "serial": "SINT-9001",
  "os_version": "Android 10",
  "app_version": "2.2.0",
  "notes": null,
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | ator `coordenador`/`admin` (matriz linha `devices`: C,U(ter)/A(ter), T9); `place_id` ativo quando preenchido; `role` obrigatório ⇔ tipo credenciável (§2) |
| Chave natural | `device_id` atribuído pelo servidor na aplicação — retentativa F3/F4 reconcilia por `GET /v1/devices?label={label}&state=` antes de re-cadastrar (duplicidade de label não é erro, é sinal para conferir) |
| Transição | cria `device(state=registered, pairing_status=none, pair_generation=0)`; emite `device.registered` |
| Conflitos | `PLACE_INACTIVE` (409); `FORBIDDEN_SCOPE` (403); `DEVICE_TYPE_NOT_CREDENTIABLE` (422) se `role` em tipo não credenciável |

### 7.2 `device.update` — atualizar cadastro

```json
"payload": { "device_id": "dev_synth01", "label": "Tablet Fervedouro 01 (reserva)", "os_version": "Android 11", "notes": "bateria trocada em 2026-11-20" }
```

| Aspecto | Regra |
|---|---|
| Corrigíveis | `label`, `site`, `owner`, `make_model`, `serial`, `os_version`, `app_version`, `notes` |
| Não corrigíveis | `type`, `role`, `place_id` (→ `device.reassign`), `state` (→ verbos §7.3–§7.6), `pairing_*`, `token_ref` — §4 |
| Transição | mantém `state`; emite `device.updated` |
| Conflitos | `DEVICE_NOT_FOUND` (404); `DEVICE_RETIRED` (409) |

### 7.3 `device.activate` — colocar em operação

```json
"payload": { "device_id": "dev_synth01" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `state` ∈ `registered` \| `maintenance` |
| Transição | `registered\|maintenance → active`; emite `device.activated`. Não emite credencial — pareamento é trilha separada (§7.8) |
| Conflitos | `DEVICE_NOT_ACTIVATABLE` (409) — já `active`, `lost` ou `retired` |

### 7.4 `device.suspend` — tirar de operação temporariamente

```json
"payload": { "device_id": "dev_synth01", "reason": "reparo de tela" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `state = active`; `reason` obrigatório |
| Transição | `active → maintenance`; emite `device.suspended`. O token **não** é revogado — credencial e estado físico são ortogonais (§3); suspensão longa segue política de revogação explícita (§7.9) |
| Conflitos | `DEVICE_NOT_ACTIVE` (409) |

### 7.5 `device.report_lost` — extravio/roubo

```json
"payload": { "device_id": "dev_synth01", "reason": "tablet nao devolvido ao fim do turno" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `state` ≠ `retired`; `reason` obrigatório |
| Transição | `* → lost` **+ revogação atômica da credencial** (`pairing_status → revoked`, `revoked_at`, token invalidado no mesmo evento — §3); emite `device.lost_reported` e `device.revoked` com `reason_kind=lost` |
| Efeito imediato | token revogado rejeita requests na hora (§6) — o efeito de segurança não espera sincronização do inventário |
| Conflitos | `DEVICE_RETIRED` (409) |

### 7.6 `device.retire` — baixa definitiva

```json
"payload": { "device_id": "dev_synth01", "reason": "fim de vida util — substituido por dev_synth07" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `reason` obrigatório |
| Transição | `* → retired` (terminal) + revogação atômica se havia credencial; emite `device.retired` (+ `device.revoked` com `reason_kind=retire` quando aplicável) |
| Terminal | `pairing_code.issue`, `device.activate`, `device.reassign` rejeitam `DEVICE_RETIRED` (409) — baixa não reverte; histórico permanece |
| Conflitos | `DEVICE_RETIRED` (409) |

### 7.7 `device.reassign` — mudar vínculo (`place_id`/`role`)

O escopo `place_id`/`role` é congelado no token (§6): mudá-lo **invalida a
credencial vigente** — não existe "edição silenciosa" de escopo.

```json
"payload": { "device_id": "dev_synth01", "place_id": "plc_synth02", "role": "operador", "reason": "realocado para a Cachoeira" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `state` ∈ `registered` \| `active` \| `maintenance`; novo `place_id` ativo; `reason` obrigatório |
| Transição | revoga a geração vigente (se houver) + aplica novo `place_id`/`role` + `pairing_status → none`; emite `device.reassigned` (+ `device.revoked` com `reason_kind=reassign`) |
| Efeito | o dispositivo opera de novo somente após novo ciclo `pairing_code.issue` → resgate — matriz §5.4 |
| Conflitos | `DEVICE_RETIRED` (409); `PLACE_INACTIVE` (409); `DEVICE_TYPE_NOT_CREDENTIABLE` (422) — `role` em tipo não credenciável |

### 7.8 `pairing_code.issue` — emitir código de pareamento

```json
"payload": { "device_id": "dev_synth01", "ttl": "PT4H" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `device` existe, `type` credenciável, `state` ≠ `lost`/`retired`, `pairing_status` ≠ `paired`; ator `coordenador`/`admin` (T9) |
| Transição | cria `pairing_code(state=issued)` com texto gerado pelo servidor (§5.1); `device.pairing_status → pending`; código vigente anterior vira `superseded`; emite `pairing_code.issued` |
| Segredo | o texto **não** aparece no evento nem na resposta do envelope — obtenção única via `GET /v1/pairing_codes/{code_ref}/reveal` (§8.3); entrega ao operador é canal humano do emissor (digitado no tablet, cartão impresso — nunca log/registro) |
| Re-pareamento | dispositivo `paired` rejeita — `device.revoke` (§7.9) precede qualquer nova geração, para que a troca de credencial sempre nasça de revogação auditada |
| Conflitos | `DEVICE_NOT_FOUND` (404); `DEVICE_RETIRED`/`DEVICE_LOST` (409); `DEVICE_STILL_PAIRED` (409); `DEVICE_TYPE_NOT_CREDENTIABLE` (422); `FORBIDDEN_SCOPE` (403) |

### 7.9 `device.revoke` — revogar credencial

A ação de segurança central do modelo (matriz §5.3–§5.4): sem ela, token
vazado é permanente.

```json
"payload": { "device_id": "dev_synth01", "reason_kind": "compromise", "reason": "tablet usado fora do turno sem registro de sessao" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `pairing_status` ∈ `pending` \| `paired`; `reason_kind` ∈ `compromise` \| `rotation` \| `reassign` \| `lost` \| `retire` \| `policy`; `reason` opcional (`pii`-adjacente) |
| Transição | `pairing_status → revoked`, `revoked_at`, invalida access+refresh da geração; código `issued`/`revealed` vigente passa a `superseded`; emite `device.revoked` |
| Efeito imediato | credencial rejeitada a partir do evento (§6); `state` físico **inalterado** — revogação não é perda (perda é §7.5) |
| Conflitos | `DEVICE_NOT_PAIRED` (409) — nada a revogar (`none`/`revoked`) |

### 7.10 `device.correct` — correção auditável

Padrão `session.correct`: nenhum evento é apagado; a correção é evento
compensatório com `supersedes_event_id`.

```json
"payload": { "supersedes_event_id": "evt_synth41", "field": "serial", "value": "SINT-9002", "reason": "serial digitado errado no cadastro" }
```

| Aspecto | Regra |
|---|---|
| Corrigíveis | `label`, `site`, `owner`, `make_model`, `serial`, `os_version`, `app_version`, `notes` (mesmo conjunto de `device.update`) |
| Não corrigíveis | `type`, `role`, `place_id`, `state`, `pairing_*`, `token_ref` — erro nesses campos é trilha própria (`reassign`, verbos de estado, revogação), nunca emenda |
| Ator | `coordenador`/`admin` — papel corretor da matriz |

## 8. Plano de autenticação — endpoints que não são `/v1/commands`

Dois endpoints ficam **fora** do envelope de comandos porque servem à
**emissão/renovação da própria credencial** — exigir `device_token` neles
seria circular. Ambos são auditados (§12), rate-limited e HTTPS-only
(THREAT_MODEL §3.2, risco R4).

### 8.1 `POST /v1/device_auth/pair` — resgatar código (operação `device.pair` do ADR §4.3)

Autenticação = posse do código + `device_id` coincidente — nenhuma
credencial prévia existe (o operador de campo não tem conta pessoal, §1).

Request:

```json
{ "device_id": "dev_synth01", "pairing_code": "XK7M-Q9DW",
  "client_meta": { "app_version": "2.2.0", "os_version": "Android 10" } }
```

Resposta `200`:

```json
{ "access_token": "dtk_…", "access_expires_at": "2026-11-20T20:00:00Z",
  "refresh_token": "dtr_…", "refresh_expires_at": "2026-12-20T12:00:00Z",
  "device": { "device_id": "dev_synth01", "role": "operador",
              "place_id": "plc_synth01", "state": "active",
              "pair_generation": 3 },
  "server_timestamp": "2026-11-20T12:00:00Z" }
```

| Aspecto | Regra |
|---|---|
| Sucesso | código `revealed`/`issued` → `redeemed`; geração aberta: `device.paired` emitido, `pairing_status=paired`, `paired_at`, `pair_generation+1`, `token_ref`/`token_rotation_seq=1`; `client_meta` grava `os_version`/`app_version` |
| Falha | `401 PAIRING_CODE_INVALID` (texto não confere), `422 PAIRING_CODE_NOT_VIABLE` (expirado/resgatado/superseded/locked), `404 DEVICE_NOT_FOUND`, `409 DEVICE_NOT_PAIRABLE` (`lost`/`retired`), `429 PAIRING_RATE_LIMITED` — toda falha grava auditoria `pairing.redeem_failed` (§12) e conta em `redeem_attempts` quando o código existe e está viável |
| Sem `idempotency_key` | resgate é naturalmente único: código de uso único + chave natural `device_id` consultável (`GET /v1/devices/{device_id}`, §9) — recuperação F4: se `pairing_status=paired`, o resgate foi aplicado; se `none`/`pending`, re-emitir código (ADR §4.3) |
| Rate limit | por `device_id` e por origem; `redeem_attempts >= 5` trava o código (`locked`) — força bruta vira evento, não credencial |

### 8.2 `POST /v1/device_auth/refresh` — renovação rotativa (matriz §5.3)

Request:

```json
{ "device_id": "dev_synth01", "refresh_token": "dtr_…" }
```

Resposta `200`:

```json
{ "access_token": "dtk_…", "access_expires_at": "…",
  "refresh_token": "dtr_…novo", "refresh_expires_at": "…",
  "server_timestamp": "…" }
```

| Aspecto | Regra |
|---|---|
| Sucesso | par novo emitido, refresh anterior invalidado, `token_rotation_seq+1` — rotação silenciosa para o operador; **não** gera evento por refresh (volume), a linhagem vive em `token_ref` + `token_rotation_seq` |
| Reuso detectado | refresh já invalidado → revoga a geração inteira + evento `device.token_reuse_detected` + `401 TOKEN_REFRESH_REUSED` — §6 |
| Falhas | `401 TOKEN_REFRESH_INVALID` (malformado/expirado/desconhecido), `401 DEVICE_CREDENTIAL_REVOKED`, `409 DEVICE_NOT_PAIRABLE` (`lost`/`retired`), `429` rate limit — falhas gravam auditoria (§12) |
| Expirou de vez | refresh fora do TTL deslizante (`P30D` sem uso) → `401 TOKEN_REFRESH_INVALID`; a saída é re-pareamento (novo código), nunca refresh infinito |

### 8.3 `GET /v1/pairing_codes/{code_ref}/reveal` — revelação única do código

Endpoint autenticado por `user_session` de `coordenador`/`admin` — é o
único caminho em que o texto do código atravessa a API:

| Aspecto | Regra |
|---|---|
| Primeira chamada | retorna `{ "pairing_code": "XK7M-Q9DW", "expires_at": "…" }`, marca `state=revealed`, emite `pairing_code.revealed` |
| Chamadas seguintes | `410 PAIRING_CODE_ALREADY_REVEALED` — metadados sem segredo em `GET /v1/pairing_codes/{code_ref}` (§9) |
| Código não vigente | `422 PAIRING_CODE_NOT_VIABLE` |
| Escopo | `coordenador` revela códigos que emitiu ou do seu território; `admin` todos — auditoria registra quem revelou (§12) |

## 9. Consultas de resultado (obrigatórias para F3/F4)

| Consulta | Uso | Autorização |
|---|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) | emissor do comando |
| `GET /v1/devices/{device_id}` | Reconciliação F4 de `device.pair` e ponto de verdade do recurso (estado + `version`) | `coordenador`/`admin`; o próprio token holder recebe a projeção `self` (§10) |
| `GET /v1/devices?place_id={p}&state={s}&label={l}` | Frota por atrativo/estado/label — leitura de gestão e reconciliação de `device.register` (§7.1) | `coordenador`/`admin` |
| `GET /v1/devices/self` | Projeção `self` do token holder: `device_id`, `role`, `place_id`, `state`, `pair_generation`, `access_expires_at` — o app exibe "pareado/sem pareamento" sem privilégio de listar frota | `device_token` |
| `GET /v1/pairing_codes/{code_ref}` | Metadados do código (`device_id`, `state`, `expires_at`) — **nunca** o texto | `coordenador`/`admin` |
| `GET /v1/devices/{device_id}/audit` | Trilha de provisionamento do dispositivo — §12 | `coordenador`/`admin` |

## 10. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `idempotency_key`, `reason`,
segredos referenciados por `*_ref`) só circula no plano **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional (Hub — `coordenador`/`admin`) | `device.*`, `pairing_code.*` completos + auditoria §12 | texto do código (só via §8.3, uma vez), material de token |
| `self` — token holder (app/tablet/TV) | Projeção `self` do §9 | qualquer outro `device`, auditoria, `token_ref` de terceiros |
| Pública (TV/QR/PWA) | **nada** — classe `admin` não tem projeção pública; a TV consome apenas o feed agregado do atrativo (ADR §6) | tudo |
| Pesquisa | **nada** — identidade de frota não é dado de pesquisa | tudo (`device_id` é excluído das exportações, taxonomia §8 projeção pesquisa) |

## 11. Autorização — fluxos por papel (aceite; matriz linha `devices` + §5)

| Papel | `device.register/update/activate/suspend` | `device.report_lost/retire/reassign/correct` | `pairing_code.issue` + reveal | `device.revoke` | auditoria (§12) |
|---|---|---|---|---|---|
| `coordenador` | C,U(ter) — T9 | ter | emitir + revelar (ter) | ter | R(ter) |
| `admin` | A(ter) — T9 | ter | emitir + revelar (ter) | ter | A(ter) — tudo |
| `operador` (device token) | — | — | — | — | projeção `self` apenas |
| `display_tv` (device token) | — | — | — | — | projeção `self` apenas |
| `gerente`, `pesquisador`, `agencia_guia`, `turista` | — | — | — | — | — |

Casos negativos explícitos (cruza matriz §4):

| # | Caso proibido | Rejeição |
|---|---|---|
| D-N1 | Qualquer papel ≠ `coordenador`/`admin` chama comandos de `device.*`/`pairing_code.*` | `403 FORBIDDEN_SCOPE` — deny-by-default (N8, T8) |
| D-N2 | Token de dispositivo chama endpoint de gestão (`/v1/devices*` exceto `/self`) ou emite `pairing_code` | `403` — token de estação não administra frota |
| D-N3 | Comando com `actor_id`/`device_id` divergente do token apresentado | `403` — regra já fixada no envelope (não é `400`) |
| D-N4 | Request com token `revoked`/`lost`/`retired` ou geração superada | `401 DEVICE_CREDENTIAL_REVOKED` — T9, §6 |
| D-N5 | Resgate com código inválido, usado, expirado, superseded ou locked | `401`/`422` do §8.1 + auditoria — spoofing §3.6/T9 |
| D-N6 | Refresh com token já rotacionado | `401 TOKEN_REFRESH_REUSED` + revogação da geração (§6) |
| D-N7 | `pairing_code.issue` para `type` não credenciável, `lost` ou `retired` | `422`/`409` — §2, §3 |
| D-N8 | Sync/escrita sem credencial de dispositivo | `401` — N10 da matriz |

Nota sobre `device_id` do envelope nestes comandos: o executor humano opera
por `user_session` (Hub/console de gestão), não por token de estação — o
`device_id` do envelope identifica a **estação de gestão** quando houver e,
em sua ausência, um identificador de sessão do plano de controle (implementação
fixa o valor; a regra de correspondência credencial↔envelope permanece).

## 12. Auditoria de provisionamento e revogação (aceite)

Trilha imutável de **dois planos** — como em todo o contrato canônico,
eventos aplicados são a série principal e as **tentativas rejeitadas
relevantes à segurança** geram registros de auditoria próprios (rejeições
de comando não aplicam efeito, mas spoofing/força bruta devem ser
constatáveis — THREAT_MODEL §3.7 "auditoria ausente"):

| Registro | Quando | Conteúdo mínimo |
|---|---|---|
| Evento aplicado | Todo comando §7 e todo sucesso de §8 | `event_id`, `server_timestamp`, `actor_id` (emissor humano ou principal do dispositivo), `device_id`, `pair_generation`, `token_ref`, `code_ref`, `reason_kind`/`reason`, `source`, `idempotency_key` do comando |
| `pairing.redeem_failed` | Falha de resgate (§8.1) | `device_id` apresentado, `code_ref` quando identificável (nunca o texto), motivo (`INVALID`/`NOT_VIABLE`/`LOCKED`/`RATE_LIMITED`/`NOT_PAIRABLE`), `redeem_attempts` resultante, origem da chamada |
| `device.token_reuse_detected` | Refresh replayado (§6/§8.2) | `device_id`, `pair_generation`, `token_ref` da geração revogada automaticamente, `token_rotation_seq` do replay |
| `device_auth.failure` | Demais falhas de §8.2 e uso de credencial revogada | `device_id`, `token_ref` quando identificável, motivo |

Consulta: `GET /v1/devices/{device_id}/audit` (§9) — série por dispositivo;
agregação por `place_id`/período é projeção operacional do Hub. Leitura:
`coordenador` R(ter), `admin` A(ter) (§11) — a auditoria **é o cenário T9**
da matriz tornado verificável.

Garantias verificáveis:

- [ ] Todo `device.paired` tem `code_ref` + `issued_by` correspondentes a um
      `pairing_code.issued` anterior — nenhuma credencial nasce sem emissor
- [ ] Todo `device.revoked` carrega `reason_kind` + `actor_id` — revogação
      sem autor/motivo não existe
- [ ] `pair_generation` + `token_ref` permitem reconstruir a linhagem
      código→token→rotações→revogação de qualquer dispositivo
- [ ] Tentativas de resgate falhas são consultáveis (`redeem_attempts`,
      `pairing.redeem_failed`) — força bruta é observável, não silenciosa
- [ ] Nenhum registro de auditoria contém texto de código, token, refresh
      token ou segredo — somente `*_ref` opacos

## 13. Salvaguardas verificáveis (resumo executável)

| # | Regra | Onde |
|---|---|---|
| S1 | Nenhum material embarcado no cliente concede privilégio; único segredo no app é o `device_token` revogável | §1 |
| S2 | Código: alfabeto sem ambíguos, ≥2⁴⁰ entropia, uso único, TTL ≤ `PT24H`, lockout ≥5 falhas, um vigente por dispositivo | §5 |
| S3 | Token: vínculo congelado `device_id+role+place_id`, access ≤ `PT24H`, refresh rotativo com reuse detection e revogação imediata | §6 |
| S4 | `lost`/`retire`/`reassign` revogam atomicamente; revogar precede registrar a perda (inventário §5) | §3, §7.5–§7.7 |
| S5 | Segredo nunca em evento, auditoria, log, registro ou resposta que não a revelação única §8.3 | §5.1, §7.8, §12 |
| S6 | Deny-by-default: só `coordenador` C,U(ter) e `admin` A(ter); token de estação não administra frota; sem credencial não escreve (N10) | §11 |
| S7 | Mudança de escopo (`place_id`/`role`) invalida credencial — re-pareamento obrigatório | §7.7 |
| S8 | Série imutável + correção compensatória; nenhum `DELETE` de dispositivo, código, token ou evento | §7.10, envelope |

## 14. Relação com o inventário de dispositivos (#108)

O registro versionado `data/devices/inventory.json` **espelha** este ciclo
de vida — o backend é a verdade da credencial, o registro é a visão
institucional patrimonial:

| Passo do fluxo (`DEVICE_INVENTORY.md` §5) | Operação canônica |
|---|---|
| 1. Cadastro (`state=registered`, `pairing=none`) | `device.register` (§7.1) |
| 2. Emissão de pareamento (`pairing=pending`) | `pairing_code.issue` (§7.8) |
| 3. Ativação (`pairing=paired`, `paired_at`, `token_ref`) | `POST /v1/device_auth/pair` (§8.1) → `device.paired` + `device.activate` |
| 4. Manutenção/substituição (`active ⇄ maintenance`) | `device.suspend`/`device.activate` (§7.3/§7.4); aparelho substituído: `device.retire` no antigo + `device.register` no novo — `device_id` nunca se reutiliza |
| 5. Perda/comprometimento (`lost` + `revoked`) | `device.report_lost` (§7.5) — revogação atômica; re-pareamento de outro aparelho = novo código |
| 6. Baixa (`retired` + `revoked`) | `device.retire` (§7.6) |

`pairing.token_ref` do registro = `token_ref` desta spec (referência opaca —
o registro continua sem segredos, §8 do DEVICE_INVENTORY). Divergência entre
registro e backend é resolvida em favor do **backend** (credencial viva é
risco; o registro é reconciliado depois — mesma ordem do passo 5 do
inventário).

## 15. Plano de validação

1. Revisão doc: links locais resolvidos; estrutura no padrão
   `monitoring-session.md`/`environmental-indicators.md`; zero artefato
   executável novo (mudança exclusivamente documental).
2. Payloads inline seguem o envelope
   [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json)
   — comandos `<entidade>.<verbo>` `snake_case`; exemplos exibem apenas o
   objeto `"payload"`.
3. Cobertura do aceite: **fluxos por papel autorizado** — §11 replica a
   linha `devices` da matriz (coordenador C,U(ter), admin A(ter), T9) e os
   demais papéis explicitamente negados; **auditoria** — §12 define
   registros, garantias e consulta.
4. Revisão cruzada: matriz §5 itens 1–6 mapeados a §1 (§5.5 contas, §5.6
   transição), §5+§7.8 (§5.1 cadastro/código), §8.1 (§5.2 pareamento),
   §6+§8.2 (§5.3 renovação), §7.5/§7.7/§7.9 (§5.4 recuperação/revogação);
   inventário §4–§5 espelhado em §3/§14; ADR §4.3 (`device.pair` por chave
   natural) coberto em §9; THREAT_MODEL §3.2–§3.4, §3.6–§3.7 nas
   salvaguardas §13.
5. Checklist de auditoria §12 conferido item a item contra o texto.

## 16. Fora de escopo

- Contas pessoais (`user_session`): emissão, MFA (D6) e política de sessão
  de `gerente`/`coordenador`/`pesquisador`/`admin` — matriz §5.5, decisão
  própria; aqui só aparecem como emissores autorizados.
- Heartbeat, alerta de offline e diagnóstico de rede da frota — tarefa 14.2
  (issue #109).
- Implementação de API, store, `pb_hooks`, FastAPI ou qualquer código —
  autorização de implementação é a decisão D-E da ADR (pendente) + scaffold
  ausente (decomposição §14.3).
- Credencial de publisher de mídia (epic #10 — protocolo de privacidade
  `BLOCKED` até D2/D3); integração real de TV/impressora/QR físicos.
- Política OTA de atualização da frota (tarefa 14.5) e inventário físico
  (#108 — já entregue o registro; cadastro de aparelhos reais é `#manual`).
- Migração do auth atual do PocketBase para este modelo — transição é
  trabalho de fase 0–3 da ADR com escopo próprio.
- Cartografia/DRP — domínio separado.

**Adendo à taxonomia:** `events/README.md` (#97) registra os tipos de evento
de monitoramento; este contrato introduz as famílias `device` e
`pairing_code` (`device.registered/updated/activated/suspended/
lost_reported/retired/reassigned/paired/revoked/corrected/
token_reuse_detected`; `pairing_code.issued/revealed/redeemed/expired/
superseded`) — entidade de governança da frota, não evento de fluxo
turístico; formalização no registro da taxonomia fica para a revisão da
#106, mesmo procedimento dos adendos de `receipt` e
`environmental-indicators`.

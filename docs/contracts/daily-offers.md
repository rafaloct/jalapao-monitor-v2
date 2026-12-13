# Spec — Ofertas espontâneas do dia (`place_offer` / "Avisos do Dia")

- **Status:** `DRAFT` — spec da onda CAMPO (`OFR-01`, fila de
  auto-desenvolvimento). Decisões de produto **travadas pelo mantenedor em
  2026-12-07** na seed §"Decisões" — itens (a)–(d) registrados no §1.
- **Seed:** [`../research/OFERTAS-ESPONTANEAS-JALAPAO.md`](../research/OFERTAS-ESPONTANEAS-JALAPAO.md)
  (SPEC-SEED M1-AVISOS) — lacuna documentada: o dono de
  atrativo/pousada/restaurante não tem canal para ofertar atividades
  espontâneas ("hoje tem almoço", "amanhã sai boia-cross"), agravada na
  baixa temporada (nov–abr) quando a cozinha só abre sob demanda.
- **Escopo:** as entidades **`place_offer`** (oferta espontânea),
  **`offer_subscriber`** (opt-in WhatsApp, `pii`) e **`offer_event`**
  (telemetria anônima); os comandos `offer.publish`, `offer.revoke`,
  `offer.correct` e `offer.act`; a publicação em **≤3 toques por template**
  no tablet do operador via offline-outbox; as projeções públicas em
  `/fila/<token>`, `/tv`, feed territorial e feed `agencia_guia`; a
  expiração automática por `valid_to`. Monitoramento turístico apenas —
  cartografia/DRP é domínio separado. **Nenhuma collection existente é
  alterada; nenhuma API implementada — este documento é especificação.**
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23), máquina de
  estados e regras P1–P8 de [`public-place-content.md`](./public-place-content.md)
  (#90, `place_notice` §8, `services` §10), superfícies públicas de
  [`queue-notification.md`](./queue-notification.md) (QUEUE-01, `/fila/<token>`)
  e da rota `/tv` (TV-1), política de consentimento
  [`../security/OPTIN-COMUNICACAO-LGPD.md`](../security/OPTIN-COMUNICACAO-LGPD.md)
  (DRAFT — CNPJ em abertura, sem gate para spec), política de timezone
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) e matriz de acesso
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (#13,
  aprovada).
- **Exemplos:** payloads inline — identificadores **sintéticos**.
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Decisões travadas (mantenedor, 2026-12-07) e princípios

**Decisões travadas** — não reabrir sem nova decisão registrada:

| # | Decisão | Efeito neste contrato |
|---|---|---|
| a | `place_offer` é **entidade separada** de `place_notice` — não um `kind` a mais | §2, §7 — oferta é comercial e convida ação; aviso é operacional. Misturar polui `notices` e quebra "todo campo classificado" |
| b | Templates estruturados **nascem `published`** (`origin=structured`); texto livre mantém `pending_verification` | §7 — reduz a latência do caso "decidi fazer almoço às 10h" sem afrouxar a regra de texto livre (P5) |
| c | `guide_feed` é canal **dominante** (~85% dos turistas chegam por agência; o guia monta o roteiro do dia) — prioridade igual a `/fila` na v1 | §8, §9 — o guia é o broadcast para quem está fora do Wi-Fi do atrativo |
| d | Opt-in WhatsApp segue `OPTIN-COMUNICACAO-LGPD.md` (DRAFT, CNPJ em abertura) — **não é gate** para spec/implementação, só para ativação em produção | §4, §12 |

**Princípios** (derivados da seed §5 e das regras do repo):

1. **Oferta é dado organizacional, nunca pessoal.** `place_offer` é classe
   `operacional` com projeção `publico`; a projeção nunca carrega nome de
   guia/dono pessoa física, telefone pessoal ou qualquer campo `pii`
   (mesma regra de `services`, `public-place-content.md` §10).
2. **Publicação ≤3 toques, template-first.** O operador de campo não
   redige: escolhe um template (toque 1), ajusta validade/opcionais
   (toque 2) e confirma (toque 3). Todo campo exigido nasce pré-preenchido
   pelo template (§5).
3. **Offline-outbox obrigatório.** O tablet publica sem conectividade: o
   comando entra na outbox transacional com `idempotency_key` e
   sincroniza quando houver link — mesmo padrão dos demais comandos
   (F3/F4 do envelope).
4. **Expiração automática é requisito nº 1.** `valid_to` é **obrigatório**;
   oferta vencida nunca projeta (P8-análogo). Default = fim do dia
   operacional BRT; categorias curtas têm default próprio (§5).
5. **Listar ≠ recomendar.** A projeção mostra só o que o próprio
   empreendimento declarou, ordenada por `valid_to` — sem ranking, score
   ou sugestão por IA (epic #7; "limite operacional ≠ capacidade
   ambiental" — aqui: vitrine ≠ curadoria).
6. **Dia civil BRT, armazenamento UTC.** `valid_from`/`valid_to` são
   gravados em UTC; exibição sempre via `tz.ts`/`America/Sao_Paulo`
   ([`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)). A verdade temporal é
   `server_timestamp`; `occurred_at` é informativo.
7. **Nada se apaga.** Revogação e correção são eventos; a trilha
   permanece (regra 1 da taxonomia §1).

## 2. Entidade `place_offer` — campos

Recurso criado por `offer.publish`; `entity` do envelope de resposta =
`"place_offer"`. Classe do registro: **`operacional`**; a projeção nos
blocos públicos (§8) é `publico` após as regras de origem/verificação
(§7).

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `offer_id` | string (`ofr_*`) | sim (servidor) | `operacional` | ID opaco, imutável; `entity_id` do envelope — **ausente de toda projeção pública** |
| `place_id` | string | sim | `operacional` | Atrativo/empreendimento da oferta — ref lógica a `places.id` (mesmo padrão de `place_visits`/`reservations`); na projeção pública aparece o `place_id` **opaco público** + rótulos (§8) |
| `category` | enum | sim | `publico` | `meal_today \| activity \| event \| day_use \| transport \| craft \| other` |
| `title` | string ≤80 | sim | `publico` | Título exibido. Se digitado livremente → `origin=free_text` e `pending_verification`; se valor do template → `origin=structured` |
| `body` | string ≤280 | não | `publico` | Detalhe curto; texto livre → `pending_verification` (P5-análogo) |
| `price_text` | string ≤40 | não | `publico` | Ex.: `"R$ 50/pessoa"` — campo estruturado curto; **nunca** dispara verificação |
| `valid_from` | RFC 3339 UTC | sim | `publico` | Início da vigência — pode ser futuro ("amanhã sai boia-cross"); exibição BRT |
| `valid_to` | RFC 3339 UTC | sim | `publico` | Fim da vigência — **obrigatório** (princípio 4); `valid_to > valid_from`; default por template (§5); `null` **proibido** |
| `meeting_point` | string ≤80 | não | `publico` | Ex.: `"portaria da pousada"` — estruturado curto |
| `max_pax` | integer \| null | não | `publico` | Vagas declaradas — informativo na v1 (não reserva nem decrementa; ver §15) |
| `contact_channel` | enum | sim | `publico` | `on_site \| whatsapp_business \| via_guide` — §2.1; nunca telefone pessoal |
| `broadcast_channels` | multi-enum | sim | `operacional` | `fila_page \| tv \| hub_feed \| guide_feed \| whatsapp_optin` — superfícies onde a oferta projeta; default = todos aplicáveis (§8) |
| `origin` | enum | sim (servidor) | `operacional` | `structured \| free_text` — derivado: `structured` quando `title`/`body` vêm do template sem digitação livre; `free_text` quando qualquer um é digitado — §7 |
| `template_ref` | string \| null | não | `operacional` | Template usado (§5) — trilha e métrica; `null` em texto livre |
| `requires_min_pax` | integer \| null | não | `operacional` | **Fase 2** — "sai se confirmar N pessoas"; reservado, sem projeção na v1 |
| `source_role` | enum | sim | `operacional` | `operador \| gerente \| coordenador` — papel do autor |
| `source_ref` | string \| null | não | `operacional` | Origem opaca (decisão, portaria) — nunca pública |
| `state` | enum | sim (servidor) | `operacional` | `pending_verification \| published \| revoked \| expired` — §7 |
| `verification_status` | enum | sim (servidor) | `operacional` | `unverified \| verified` — o público vê o resultado em `meta.verification_level` |
| `verified_by` | string \| null | condicional | `operacional` | `actor_id` do verificador — obrigatório em `verified`; trilha, nunca pública |
| `notes` | string \| null | não | `operacional` | Nota interna — `pii`-adjacente, nunca projetada |
| `meta` | object | sim (servidor) | — | Proveniência da projeção: `source_role`, `source_label`, `verification_level`, `updated_at`, `valid_until=valid_to`, `update_cadence=on_change`, `stale_after=valid_to` — §7.3 |

### 2.1 `contact_channel` — como o contato projeta

| Valor | Projeção pública |
|---|---|
| `on_site` | `"Procure a portaria/recepção"` + `meeting_point` quando presente |
| `via_guide` | `"Fale com seu guia/agência"` — **nenhum dado de contato**; não aciona `offer_subscriber` (OPTIN §4.5) |
| `whatsapp_business` | Contato **público verificado do empreendimento** declarado em `place_content`/`services.link` (mesma regra P7 do contrato de conteúdo); **nunca** digitado na oferta, **nunca** `places.contact_phone` (é `pii`). Sem contato verificado cadastrado → degrada para `on_site` |

## 3. Entidade `offer_subscriber` — opt-in WhatsApp (`pii`, isolada)

Registro de consentimento para o digest de ofertas — classe **`pii`**,
**segregada** de qualquer projeção pública e de exportação de pesquisa sem
minimização (matriz §2). Ciclo de vida completo em
[`../security/OPTIN-COMUNICACAO-LGPD.md`](../security/OPTIN-COMUNICACAO-LGPD.md)
§3 — este contrato apenas fixa o schema; a política manda nas regras.

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `subscriber_id` | string (`sub_*`) | sim (servidor) | `pii` | ID opaco — nunca em projeção pública (renomeado de `obs_*` da seed: `obs_*` já denota `environmental_observation`) |
| `contact` | string | sim | `pii` | Telefone (WhatsApp) ou e-mail — sai apenas no payload criptografado para a Meta Cloud API (OPTIN §4.6); retenção por `RETENTION_POLICY.md` |
| `consent_basis` | string | sim | `pii` | `sha256` do texto de consentimento exibido + versão (ex.: `v1-2026-12-07`) — OPTIN §5 |
| `channel` | enum | sim | `pii` | `whatsapp` na v1 — futuros canais equivalentes seguem a mesma política |
| `opt_in_at` | RFC 3339 UTC | sim | `pii` | Momento do consentimento |
| `opt_out_at` | RFC 3339 UTC \| null | não | `pii` | Revogação ("SAIR", link, pedido ao operador) — efetiva em ≤24h; registro vira tombstone |
| `interests` | multi-enum | sim | `pii` | Categorias de `place_offer.category`; default `all` |
| `region_scope` | enum | sim | `pii` | `place \| circuit \| territory` — escopo territorial do digest |
| `last_interaction_at` | RFC 3339 UTC \| null | não | `pii` | Base do decaimento de 180 dias sem interação (OPTIN §3.5) |

Regras vinculantes (OPTIN §4): opt-in **sempre separado** — nunca
condição de fila, posição ou serviço; digest **1×/manhã BRT** (frequência
máxima); conteúdo = somente `place_offer` `published`+`verified` vigentes;
`offer_subscriber` ausente de qualquer endpoint público.

## 4. Entidade `offer_event` — telemetria anônima (append-only)

Série imutável de telemetria de alcance — **mesma classe dos eventos de
fila** (`operacional`, projeção agregada). Distinta dos eventos de ciclo de
vida (`offer.published` etc., §6): `offer_event` mede **audiência e
resposta**, não estado.

```json
"offer_event": {
  "type": "viewed | acted | broadcast_sent | broadcast_failed",
  "offer_ref": "ofr_synth01",
  "place_id": "plc_synth03",
  "channel": "fila_page | tv | hub_feed | guide_feed | whatsapp_optin",
  "occurred_at": "2026-12-08T14:32:00Z",
  "aggregate_only": true
}
```

| Regra | Detalhe |
|---|---|
| `viewed` | Emitido pelas superfícies de projeção (§8) em **janelas agregadas** (ex.: contagem por oferta×canal×hora) — nunca 1 evento por turista identificável; sem `subscriber_ref`, token, device ou qualquer identificador pessoal |
| `acted` | Emitido por `offer.act` (§6.4) — o operador marca "turista chegou citando esta oferta"; só contagem |
| `broadcast_sent`/`broadcast_failed` | Emissão do digest WhatsApp por `offer_subscriber` — registra **quantidade**, nunca o contato |
| `aggregate_only` | Sempre `true` — declaração estrutural de que o evento não carrega indivíduo |
| Relatório | Agrega por atrativo×dia×canal ("quantos viram/agiram") — insumo do Plano de Manejo para medir ativação da economia local na baixa temporada (seed §5.10) |

## 5. Templates do operador — catálogo da v1

O template pré-preenche `category`, `title`, `valid_to` e
`broadcast_channels`; o operador só pode tocar opcionais
(`price_text`, `max_pax`, `meeting_point`) e a validade — cada toque além
da confirmação é opcional, não exigido.

| `template_ref` | `category` | `title` padrão | `valid_to` default (local BRT) | Notas |
|---|---|---|---|---|
| `almoco_hoje` | `meal_today` | `"Almoço hoje"` | **15:00** do dia corrente | Caso nº 1 da baixa temporada — cozinha sob demanda (seed §2.2) |
| `jantar_hoje` | `meal_today` | `"Jantar hoje — encomendar"` | **16:00** do dia corrente | Janela de encomenda de jantar (~16h, RELATOS §2); a oferta expira quando a encomenda fecha |
| `atividade` | `activity` | `"Atividade"` (nome pedido em lista curta: boia-cross, cavalgada, trilha, tirolesa) | Horário de saída informado (obrigatório no toque 2) | Boia-cross/rafting/trilha são os opcionais documentados (seed §3) |
| `evento` | `event` | `"Evento"` | 23:59 do dia corrente | Ex.: Festa da Colheita do Capim Dourado (seed §3) |
| `day_use` | `day_use` | `"Day use hoje"` | Fim do horário de funcionamento do atrativo | Piscina/área sem pernoite |
| `transporte` | `transport` | `"Transporte"` | Horário de saída informado | Translado/4×4 avulso |
| `artesanato` | `craft` | `"Artesanato"` | Fim do dia | Capim dourado / associações comunitárias — CLPI: só locais `active`+aprovados |
| `texto_livre` | `other` | digitado | informado | **`origin=free_text` → `pending_verification`** (decisão b) |

**Fluxo (≤3 toques):** botão **"Avisar hoje"** na home do atrativo →
(toque 1) grade de templates → tela de confirmação pré-preenchida →
(toque 2) confirma/ajusta validade e opcionais → (toque 3) **Publicar** →
outbox → sync → `published`/`pending_verification` conforme §7.

**Ações sobre avisos ativos do próprio local:** **revogar** ("acabou a
comida" — `offer.revoke`), **duplicar para amanhã** (atalho do cliente que
emite novo `offer.publish` com o mesmo `template_ref` e `valid_*` +1 dia
— não é comando novo) e **listar** avisos ativos.

## 6. Comandos (envelope de `monitoring-session.md` §1–§3)

### 6.1 `offer.publish` — publicar oferta

```json
"payload": {
  "place_id": "plc_synth03",
  "template_ref": "almoco_hoje",
  "category": "meal_today",
  "title": "Almoço hoje",
  "body": null,
  "price_text": "R$ 40/pessoa",
  "valid_from": "2026-12-08T13:00:00Z",
  "valid_to": "2026-12-08T18:00:00Z",
  "meeting_point": "restaurante da pousada",
  "max_pax": 20,
  "contact_channel": "on_site",
  "broadcast_channels": ["fila_page", "tv", "hub_feed", "guide_feed"],
  "source_role": "operador",
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `place_id` `active` **e** `public_approved`; ator autorizado (§10); `valid_to > valid_from`; `category`/`contact_channel`/`broadcast_channels` no enum |
| Origem | `origin=structured` quando `title`/`body` são os valores do `template_ref` (edição de opcionais estruturados não altera a origem); `origin=free_text` quando `title` ou `body` foram digitados |
| Transição | `origin=structured` **ou** `source_role=coordenador` → nasce `published`; `origin=free_text` de `operador`/`gerente` → `pending_verification` até `offer.correct` verificar; emite `offer.published` |
| Idempotência | `idempotency_key` da outbox — `duplicate` devolve a confirmação original; republicar após restart reconcilia por `GET /v1/place_offers?place_id=&state=` (chave natural não existe: a oferta é recurso novo, dedup é pela key) |
| Conflitos | `FORBIDDEN_PLACE` (403); `PLACE_INACTIVE` (409); `OFFER_WINDOW_INVALID` (422 — `valid_to ≤ valid_from` ou `valid_to` ausente); `BROADCAST_CHANNEL_INVALID` (422 — ex.: `whatsapp_optin` sem política ativa) |

### 6.2 `offer.revoke` — retirar oferta antes do prazo

```json
"payload": { "offer_ref": "ofr_synth01", "reason": "sold_out" }
```

| Aspecto | Regra |
|---|---|
| `reason` | enum opcional `sold_out \| cancelled \| weather \| other` — telemetria; motivo livre entra em `notes` (`operacional`) |
| Transição | `published → revoked` (também de `pending_verification`); emite `offer.revoked`; projeções removem o item na próxima versão; a trilha permanece |

### 6.3 `offer.correct` — correção e verificação

Mesmo padrão de `notice.correct` (`public-place-content.md` §12.5):
correção pontual por campo e verificação (`field:"verification_status"`,
`value:"verified"` + `verified_by`) são o mesmo verbo.

| Aspecto | Regra |
|---|---|
| Corrigíveis | `title`, `body`, `price_text`, `valid_from`, `valid_to`, `meeting_point`, `max_pax`, `contact_channel`, `broadcast_channels`, `category`, `verification_status` |
| Re-verificação | alterar `title`/`body` com texto digitado recua a oferta para `pending_verification` e `origin=free_text` — oferta editada não herda verificação; alterar só campos estruturados preserva `published` |
| Verificação | `verified` exige `coordenador` (texto livre) ou `peer` (campos estruturados, mesmo empreendimento) — `FORBIDDEN_VERIFICATION` (403) |

### 6.4 `offer.act` — registrar "chegou por esta oferta"

```json
"payload": { "offer_ref": "ofr_synth01", "pax_qty": 4 }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | oferta `published` vigente no `place_id` do ator |
| Transição | anexa `offer_event{type=acted}` (§4) — nunca altera estado da oferta; `pax_qty` opcional conta pessoas, default 1 |

## 7. Máquina de estados e proveniência

### 7.1 Estados (espelho de `place_notice`, `public-place-content.md` §8)

```
                 offer.publish
        ┌───────────┴────────────┐
        │                        │
 origin=structured          origin=free_text
 ou source_role=coordenador  (operador/gerente)
        │                        │
        ▼                        ▼
   published ◀── offer.correct  pending_verification
        │        verified            │
        │                            │
        ├── offer.revoke ──► revoked ◄── offer.revoke
        │
        └── now > valid_to ──► expired (detectado na projeção —
                               permanece na trilha; varredura pode
                               marcar `state=expired` para relatório)
```

`pending_verification` e `expired` **nunca** projetam; `revoked` sai da
projeção na próxima versão. A coordenação é a instância verificadora
máxima — `source_role=coordenador` nasce `published` mesmo em texto livre
(decisão b não limita o papel verificador).

### 7.2 Vigência e expiração

- `valid_from`/`valid_to` em **UTC**; exibição BRT (`tz.ts`) — caso de
  teste: oferta "11h–14h" nunca vira "08h–11h".
- `valid_to` default = fim do dia operacional BRT (23:59:59.999
  `America/Sao_Paulo` = 02:59:59.999Z do dia seguinte) salvo default de
  template (§5); `valid_from` default = `server_timestamp`.
- A projeção exibe somente `valid_from ≤ now ≤ valid_to` — vencida, o item
  some (não aparece "desatualizado": oferta expirada é inexistente, P8).

### 7.3 `meta` na projeção

Cada item projetado carrega `meta` (mesmo contrato de proveniência de
`public-place-content.md` §7): `source_role`→`source_label` ("Gestão do
local", "Monitor de campo", "Coordenação territorial"),
`verification_level` (`none` quando `origin=structured` — declarado, não
revisado; `peer`/`coordinator` após verificação), `updated_at`,
`valid_until=valid_to`, `update_cadence=on_change`,
`stale_after=valid_to`.

## 8. Projeções públicas por superfície

Item público da oferta (classe `publico` apenas):

```json
{
  "category": "meal_today",
  "title": "Almoço hoje",
  "body": null,
  "price_text": "R$ 40/pessoa",
  "valid_from": "2026-12-08T13:00:00Z",
  "valid_to": "2026-12-08T18:00:00Z",
  "meeting_point": "restaurante da pousada",
  "max_pax": 20,
  "contact": { "channel": "on_site", "label": "Procure a portaria/recepção" },
  "place": { "place_id": "plc_synth03", "name": "Pousada do Sossego", "region": "Circuito Dunas" },
  "meta": { "source_label": "Gestão do local", "verification_level": "none",
            "updated_at": "2026-12-08T13:02:11Z", "valid_until": "2026-12-08T18:00:00Z",
            "update_cadence": "on_change", "stale_after": "2026-12-08T18:00:00Z" }
}
```

**Excluídos sempre:** `offer_id`, `source_ref`, `verified_by`, `notes`,
`broadcast_channels` (a superfície já é o canal), `requires_min_pax`,
dados de `offer_subscriber`, envelope completo.

| Superfície | Audiência | O que mostra | Regra |
|---|---|---|---|
| `/fila/<token>` — bloco "No Jalapão hoje" | `turista` (PWA no Wi-Fi do atrativo) | Ofertas vigentes do **próprio atrativo** + do circuito, ordenadas por `valid_to`; abaixo da posição na fila | Mesma página de `queue-notification.md` §3 — turista esperando é a audiência cativa; só `broadcast_channels ∋ fila_page` |
| `/tv` (rota TV-1) | `display_tv` | Rotação de até **N** ofertas vigentes entre quadros de fila | Tipografia grande, alto contraste, `prefers-reduced-motion`; só `broadcast_channels ∋ tv` |
| Feed territorial — `GET /v1/public/offers` | pública | Ofertas vigentes por `circuit`/`date` — bloco `offers` também entra no `public_place_profile` (§8.1) | **Anti-enumeração (N9):** só atrativos `active` + `public_approved`; sem expor atrativo sensível não aprovado; só `hub_feed` |
| Feed do guia — `agencia_guia` | `agencia_guia` (conta limitada) | Mesma projeção agregada por circuito + filtro por data/categoria — consulta de manhã na vila (onde há sinal) monta o roteiro | **Canal dominante** (decisão c); agregado, sem PII de turista/dono (N3); só `guide_feed` |
| Digest WhatsApp opt-in | `offer_subscriber` | 1 mensagem/manhã BRT com ofertas vigentes do `region_scope`/`interests` | OPTIN §4; só `whatsapp_optin`; conteúdo = `published`+`verified` vigentes |

### 8.1 Bloco `offers` no `public_place_profile`

Este contrato **estende** o documento público de
`public-place-content.md` §2 com o bloco `offers` (array de itens §8,
`meta` própria por item) — a extensão formal daquele documento acontece na
revisão/implementação, sem retroeditar este spec. `notices` continua
exclusivo para avisos operacionais (decisão a).

**Alcance fora do Wi-Fi (seed §5.5):** atrativos têm Wi-Fi (Starlink); a
estrada não tem sinal. Fora do atrativo o turista é alcançado por:
guia/agência (canal dominante), telões/vilas, digest WhatsApp ao passar
por sinal, e PWA cache-first que retém ofertas já vistas. **Não prometer
push na estrada.**

## 9. Consultas

| Consulta | Audiência | Uso |
|---|---|---|
| `GET /v1/public/offers?circuit={c}&date={d}&category={k}` | pública (`turista`, `display_tv`, `agencia_guia` agg) | Feed territorial — só ofertas vigentes `published`+`verified` de atrativos `active`+`public_approved` |
| `GET /v1/public/places/{place_id}/profile` | pública | Documento §8.1 com bloco `offers` |
| `GET /v1/place_offers?place_id={p}&state={s}` | operacional | Ofertas por estado — trilha completa (`revoked`/`expired` incluídos); reconciliação F4 do cliente |
| `GET /v1/commands/{idempotency_key}` | operacional | Retry dos comandos §6 (F3) |
| `GET /v1/offer_events?place_id={p}&date={d}` | operacional/pesquisa | Telemetria agregada por atrativo×dia — relatório "viram/agiram" |

`offer_subscriber` **não** tem consulta pública nem agregada — acesso só
operacional para gestão do consentimento (OPTIN §3) e pelo subsistema de
digest.

## 10. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `offer.publish` | `offer.revoke` | `offer.correct` (verificar) | `offer.act` | leitura |
|---|---|---|---|---|---|
| Operador | atr — `source_role=operador` | atr | não | atr | atr + projeções |
| Gerente | emp — `source_role=gerente` | emp | peer (campos estruturados, próprio emp) | emp | emp + projeções |
| Coordenador | ter — `source_role=coordenador` (nasce `published`) | ter | sim (texto livre e `coordinator`) | ter | território |
| `agencia_guia` | — | — | — | — | `guide_feed` agregado (agg) |
| `display_tv`, `turista` | — | — | — | — | projeções públicas apenas |
| Pesquisador | — | — | — | — | `offer_event` agregado/minimizado |
| Admin técnico | ter | ter | sim | ter | tudo + auditoria |

## 11. Modo interim (PocketBase/Hive) — mapeamento

A API v1 não existe (GH-116 é scaffold); o modo interim publica pelo
caminho **tablet → Hive/outbox → sync → PocketBase → Hub**. Convenções do
baseline preservadas; coleções **novas**, nenhuma existente alterada:

| Entidade §2–§4 | Collection PocketBase (a criar na implementação) | Notas |
|---|---|---|
| `place_offer` | `place_offers` | Campos espelho da tabela §2 + `op_id` (idempotência da outbox); `state` controlado pelo app + regras de collection; `offer_id` = `id` PB ou `ofr_*` local |
| `offer_subscriber` | `offer_subscribers` | `pii` isolada: regras de collection restritivas; escrita apenas pelo endpoint de opt-in do Hub (captura na `/fila`), nunca pelo tablet de campo nem por token público |
| `offer_event` | `offer_events` | Append-only (`updateRule`/`deleteRule` nulos, padrão `manual_adjustment_events`/`print_jobs`); escrita agregada pelo Hub (`viewed`) e pela outbox (`acted`) |

O envelope de comando §6 é transportado pela **outbox transacional**
(op_id UUID v4/v7, mesma transação da mutação local — SYNC-01); a
semântica `applied`/`duplicate`/`rejected` vale quando a API v1 assumir —
no interim, `applied` ≈ registro confirmado no servidor após sync, e a
máquina de estados §7 é aplicada no app + regras de collection
(divergência registrada: `FORBIDDEN_*`/`OFFER_WINDOW_INVALID` são
validações de cliente no interim).

## 12. Opt-in WhatsApp — referência normativa

A política
[`../security/OPTIN-COMUNICACAO-LGPD.md`](../security/OPTIN-COMUNICACAO-LGPD.md)
(DRAFT genérica, CNPJ em abertura) **manda** em: captura (ponto único,
checkbox desmarcado, texto integral no ato), `consent_basis`
(sha256+versão), digest 1×/manhã BRT, revogação "SAIR"/link ≤24h,
decaimento 180d, eliminação no ciclo de purge, e proibições (opt-in nunca
condição de serviço; `via_guide` não coleta contato; Web Push de fila não
exige contato). Pendências de regularização daquele doc **bloqueiam
produção, não o piloto nem esta spec** (decisão d).

## 13. Relação com o baseline legado (sem migração aqui)

| Legado/existente | Leitura neste contrato |
|---|---|
| `place_notice` (spec #90) | Canal **operacional** separado — oferta nunca entra em `notices` (decisão a) |
| `places.status`/`approved_at` | Portão de projeção: `≠active` ou não aprovado → oferta não projeta (P7-análogo) |
| `places.contact_phone` | `pii` — **jamais** usado como contato de oferta (§2.1) |
| `queue_token`/`/fila/<token>` (QUEUE-01) | Superfície que hospeda o bloco "No Jalapão hoje" |
| `/tv` (TV-1) | Superfície de rotação |
| `users.role=agencia_guia` | Papel consumidor do `guide_feed` — já existe no schema |
| Outbox Hive→PB (SYNC-01) | Transporte offline dos comandos no modo interim |
| `hub/src/lib/tz.ts` | Helpers BRT obrigatórios na exibição |

## 14. Salvaguardas verificáveis (aceite OFR-01)

| # | Regra | Verificação |
|---|---|---|
| O1 | `place_offer` separada de `place_notice`; `notices` não recebe oferta | Revisão doc + teste da projeção |
| O2 | `origin=structured` nasce `published`; `origin=free_text` nasce `pending_verification`; `source_role=coordenador` nasce `published` | Casos de teste da máquina §7 |
| O3 | `expired` automático: `now > valid_to` remove o item de toda projeção — oferta vencida **nunca** exibida | Teste de borda `valid_to` |
| O4 | Publicação ≤3 toques por template, 100% offline: comando na outbox com `idempotency_key`, sync posterior confirma | Teste offline-outbox |
| O5 | Projeção pública contém **somente** campos `publico` — sem `offer_id`, `source_ref`, `verified_by`, `notes`, `broadcast_channels`, `contact` pessoal, `subscriber` | Conferência campo a campo §8 |
| O6 | `contact` nunca é telefone pessoal nem `places.contact_phone`; `whatsapp_business` só projeta contato público verificado | Revisão §2.1 |
| O7 | `offer_subscriber` ausente de qualquer endpoint público; opt-in explícito separado, `opt_out` funcional, digest só com `published`+`verified` vigentes | Revisão §3/§12 + teste de endpoint |
| O8 | Oferta de `place.status≠active` ou não aprovado nunca projeta (feed, `/fila`, `/tv`, digest) | Teste de portão |
| O9 | `guide_feed` retorna agregados por circuito — sem PII de turista/dono (N3) | Revisão §8 + teste N3-análogo |
| O10 | Horários armazenados UTC, exibidos BRT via `tz.ts` — "11h–14h" não vira "08h–11h" | Teste de conversão |
| O11 | `offer_event` registrado por canal (`viewed`/`acted`/`broadcast_*`), relatório por atrativo×dia; `aggregate_only=true` sempre | Revisão §4 + consulta §9 |
| O12 | Sem ranking/score/sugestão — projeção ordena por `valid_to` apenas | Revisão §8 |

## 15. Fase 2 registrada (não implementar na v1)

- `requires_min_pax` — "sai se confirmar N pessoas" (modelo "grupo mínimo
  não fechado", RELATOS §7 reclamação #10) com confirmação de interesse.
- `max_pax` como contador vivo (decremento por `offer.act`/confirmação) —
  v1 é só informativo.
- Web Push de ofertas fora do atrativo e envio real de WhatsApp (Meta
  Cloud API) — ativação `#manual`/produção; OPTIN já cobre o consentimento.
- Digest por e-mail/push PWA e `region_scope=circuit` editorialmente curado.

## 16. Plano de validação

1. Revisão doc: links locais resolvidos; padrão dos contratos vizinhos;
   zero artefato executável novo; mudança exclusivamente documental.
2. Conferência campo a campo §2–§4 contra `ACCESS_MATRIX.md` §2 (classes
   `publico`/`operacional`/`pii`) — incluindo O5–O7/O9.
3. Checklist de salvaguardas §14 item a item.
4. Payloads inline seguem o envelope `schema/command-envelope.schema.json`
   (campos do envelope omitidos por clareza — `"payload"` é o objeto
   exibido).
5. Revisão cruzada: seed §SPEC-SEED (campos/telas/aceites), decisões
   travadas §1, `public-place-content.md` §8/§15 (máquina e regras P*),
   `queue-notification.md` (superfície `/fila`), OPTIN §4 (regras de
   produto), TIMEZONE_POLICY (UTC/BRT).

## 17. Fora de escopo

- Implementação de API, app, Hub, collections ou qualquer código —
  tarefas seguintes da fila.
- Alteração de `public-place-content.md` (o bloco `offers` é especificado
  aqui como extensão — §8.1) e de qualquer outro documento.
- Envio real de WhatsApp/Meta Cloud API, Web Push backend, ranking/IA,
  reserva de vagas, pagamento da oferta — §15 e decisões `#manual`.
- Cartografia/DRP — domínio separado.

## Addendum de execução — v1 estrutural do tablet/Hub

- O app publica somente templates estruturados (`origin=structured`) por outbox
  offline, sem texto livre e sem `offer_subscriber`/WhatsApp.
- O cadastro local guarda estado/pendência; a outbox usa
  `entity_type=place_offer` e reconcilia com a collection `place_offers`.
- O Hub projeta ofertas vigentes em `/atrativos`, detalhe do atrativo,
  `/fila/<token>` e `/tv`, mantendo somente campos públicos.
- A mesma governança de `nearby-places` decide se o local pode aparecer: local
  restrito, bloqueado, barreira ou CLPI pendente/rejeitado não projeta oferta.
- `place_events` permanece programação operacional legada; `place_notice`
  continua exclusivo para avisos operacionais e `media_snapshot` não participa.
- Revisão futura continua separada: texto livre/verificação, opt-in WhatsApp,
  feed autenticado do guia e telemetria `offer_event`.

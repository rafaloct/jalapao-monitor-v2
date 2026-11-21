# Schema — métodos de pagamento configuráveis por empreendimento

- **Status:** `PROPOSED` — recorte do epic
  [#6](https://github.com/rafaloct/jalapao-monitor-v2/issues/6) (tarefa 6.5 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#89](https://github.com/rafaloct/jalapao-monitor-v2/issues/89).
- **Escopo:** a entidade **`payment_method`** — o catálogo de métodos de
  pagamento que cada empreendimento declara aceitar — seus campos, o enum
  `kind`, o perfil de confirmação (`settlement`), os comandos
  `payment_method.define`, `payment_method.update`, `payment_method.retire`
  e `payment_method.correct`, o versionamento da lista e a proibição de
  segredos. **Sem gateway real e sem dado de conta** — o catálogo declara
  formas operacionais de cobrança; não move dinheiro. Monitoramento
  turístico apenas — cartografia/DRP é domínio separado.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída),
  entidade `payment` e dois perfis de confirmação de
  [`payment-print-events.md`](./payment-print-events.md) §2/§5 (#86),
  bloco `payment` do documento em [`receipt.md`](./receipt.md) §2.1 (#85),
  agregação por `method_ref` de [`daily-close.md`](./daily-close.md) §4
  (#88) e taxonomia [`events/README.md`](./events/README.md) §2.4 (#97).
  Nenhuma API implementada — este documento é especificação.
- **Exemplos:** payloads inline — identificadores **sintéticos** (a issue
  permite somente este arquivo; nenhum artefato em `examples/` nesta
  entrega).
- **Schema executável:** [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Posição no domínio

`payment.method_ref` e `receipt.payment.method_ref` são referências opacas a
uma entrada deste catálogo (`payment-print-events.md` §2, `receipt.md`
§2.1). O catálogo é **por empreendimento**: cada `payment_method` pertence
a um `place_id` — a unidade onde a cobrança ocorre (`payment.place_id`) e
que delimita o escopo `emp` do gerente na matriz. Não existe recurso
`enterprise` separado neste contrato (registro D1, §12).

Regras derivadas:

1. **`method_ref` nunca é texto livre nem dado de conta.** A referência é
   opaca (`pm_*`) — PAN, chave PIX, número de conta/agência, tokens de
   provedor e qualquer material verificável **nunca** entram no catálogo
   (§11 — aceite da #89: nenhum segredo no schema).
2. **Declaração operacional, não integração.** "PIX" aqui significa "o
   operador declara que conferiu o PIX no app do empreendimento" — mesma
   natureza do `payment.settled` como ato do operador
   (`payment-print-events.md` D5). Nenhum campo representa gateway, PSP,
   maquininha, emissão fiscal ou dados bancários.
3. **O catálogo é parte da configuração do empreendimento**, gerida por
   gerente/coordenador — não é recurso público nem dado de pesquisa (§9).
4. **Nada se apaga.** Método fora de uso é `disabled`/`retired` — o
   `method_ref` permanece resolvível para sempre: pagamentos, recibos e
   fechamentos históricos continuam legíveis (regra 1 da taxonomia §1).

## 2. Entidade `payment_method` — campos (`entity_id` = `method_ref`)

Recurso criado por `payment_method.define`; `entity` do envelope de
resposta = `"payment_method"`. Classe de dados: **`operacional`** —
metadado de configuração, sem `pii` (matriz §2).

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `method_ref` | string (`pm_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural global, nunca reutilizada (mesmo padrão de `payment_ref`/`visit_ref`); é o valor carregado por `payment.method_ref` |
| `place_id` | string | sim | Empreendimento/atrativo dono do método — escopo `emp` do gerente |
| `key` | string `snake_case` | sim | Nome canônico do método dentro do catálogo (ex.: `"dinheiro"`, `"pix"`, `"conta_agencia"`); único por `place_id` **entre métodos não `retired`** — §6.1 |
| `label` | string | sim | Rótulo pt-BR de exibição e impressão no recibo (ex.: `"PIX"`, `"Cartão de débito"`) — nunca contém dado de conta (§11) |
| `kind` | enum | sim | Família do método — §3: `cash` \| `pix` \| `card_debit` \| `card_credit` \| `bank_transfer` \| `agency_invoice` \| `other`; `other` exige `notes` |
| `settlement` | enum | sim | Perfil de confirmação — §4: `immediate` (conferido no ato) \| `deferred` (autoriza e confirma depois) |
| `accepts_channel` | set de enum \| null | não | Subconjunto de `walk_in` \| `agency` \| `online` que o método atende; `null`/omitido = todos os canais do `payment.channel` |
| `sort_order` | integer ≥0 | sim | Posição no seletor do operador; empates ordenam por `key` |
| `state` | enum | sim (servidor) | `active` \| `disabled` \| `retired` — §5 |
| `spec_version` | string SemVer | sim (servidor) | Versão desta spec vigente no `payment_method.defined` (lineage — mesmo expediente de `daily_close.spec_version`) |
| `notes` | string \| null | não | Nota operacional curta — `pii`-adjacente (matriz §2); proibido dado de conta/chave (§11); obrigatório quando `kind=other` |
| `disabled_at` / `retired_at` | RFC 3339 UTC \| null | (servidor) | `server_timestamp` das transições de §5 |

**Imutáveis após `active`:** `method_ref`, `place_id`, `key`, `kind` —
mudança de família ou de nome canônico é `retire` + `define` com
`method_ref` novo: reinterpretar um `method_ref` já referenciado por
pagamentos corromperia as agregações históricas (`daily-close.md` §4,
`data-dictionary.md` §5.4).

## 3. Famílias — enum `kind`

| `kind` | `settlement` típico | Significado operacional |
|---|---|---|
| `cash` | `immediate` | Dinheiro contado no ato |
| `pix` | `immediate` \| `deferred` | PIX conferido pelo operador no app do empreendimento (immediate) ou a confirmar depois (deferred) — a escolha é do empreendimento, por método |
| `card_debit` | `immediate` | Cartão de débito aceito na maquininha **do próprio empreendimento** — o operador confere o comprovante da maquininha; a transação do cartão é externa a este contrato |
| `card_credit` | `immediate` | Idem, crédito |
| `bank_transfer` | `deferred` | TED/transferência a confirmar em extrato — nunca `immediate` |
| `agency_invoice` | `deferred` | Conta/faturamento de agência parceira — a cobrança efetiva é externa; `accepts_channel` típico: `agency` |
| `other` | qualquer | Forma não prevista — exige `notes` descrevendo |

`kind` é classificação operacional — **não** codifica provedor, bandeira,
adquirente ou conta. Duas variantes do mesmo `kind` com `settlement`
distintos são dois métodos (`key`s distintas, ex.: `pix` ×
`pix_a_confirmar`).

## 4. Perfil de confirmação — `settlement`

O `settlement` do método governa qual dos dois perfis de `payment.settle`
(`payment-print-events.md` §5.2) a cobrança pode usar:

| `settlement` | Perfis permitidos |
|---|---|
| `immediate` | Ambos os perfis: `payment.authorize` → `payment.settle` (a) **ou** `payment.settle` direto (b — pagamento imediato: dinheiro, PIX conferido no ato) |
| `deferred` | Somente o ciclo `payment.authorize` → `payment.settle` (a): a cobrança nasce `authorized` e confirma depois. `payment.settle` perfil (b) sobre método `deferred` rejeita **`METHOD_REQUIRES_AUTHORIZE` (409)** |

**Validações que o catálogo impõe sobre `payment.authorize` e
`payment.settle` perfil (b)** — avaliadas no momento do comando, contra o
estado vigente do método:

| Regra | Rejeição |
|---|---|
| `method_ref` existe | `METHOD_NOT_FOUND` (404) |
| `state=active` | `METHOD_INACTIVE` (409) — `disabled`/`retired` não inicia cobrança nova |
| `method.place_id = payment.place_id` | `METHOD_SCOPE_MISMATCH` (409) — método é do catálogo do próprio empreendimento |
| `payment.channel ∈ accepts_channel` quando declarado | `METHOD_CHANNEL_MISMATCH` (409) |
| perfil (b) exige `settlement=immediate` | `METHOD_REQUIRES_AUTHORIZE` (409) |

**O ciclo do dinheiro não revalida o catálogo.** `payment.settle` perfil
(a), `payment.refund`, `payment.void` e `payment.correct` sobre pagamento
já existente **não** consultam o estado do método: desabilitar ou aposentar
um método bloqueia somente autorizações **novas** — o dinheiro pendente
declarado segue seu ciclo normal (encontrável como `open_payment` no
fechamento, `daily-close.md` §5). `payment.correct` trocando `method_ref`
aplica as mesmas validações acima ao método de destino.

## 5. Máquina de estados

```
            payment_method.define
                    │
                    ▼
        ┌─────► active ⇄ disabled ────┐
        │         (payment_method.update — toggle operacional)
        │           │
        │           └────── payment_method.retire ──────► retired
        └─────────────────────────────────────────────► (terminal)
```

- `active` — oferecido no seletor do operador e aceito em `payment.*`.
- `disabled` — suspenso operacionalmente (maquininha fora do ar, conta PIX
  em manutenção): reversível por `payment_method.update` `state → active`;
  some do seletor e rejeita novas autorizações (`METHOD_INACTIVE`), mas
  permanece no catálogo e resolve normalmente para histórico.
- `retired` — removido definitivamente do catálogo: terminal, `reason`
  obrigatório; libera a `key` para método futuro; o `method_ref` **nunca**
  é reutilizado nem deixa de resolver — a série preserva.

Não existe `DELETE`: a unicidade de `key` é avaliada **somente entre
métodos não `retired`** (§6.1).

## 6. Comandos (envelope de `monitoring-session.md` §1–§3)

### 6.1 `payment_method.define` — incluir método no catálogo

```json
"payload": {
  "method_ref": "pm_synth_pix",
  "place_id": "plc_synth_rest01",
  "key": "pix",
  "label": "PIX",
  "kind": "pix",
  "settlement": "immediate",
  "accepts_channel": null,
  "sort_order": 10,
  "notes": null,
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `place_id` ativo e autorizado ao ator (§10); todos os campos obrigatórios de §2 presentes; `notes` presente quando `kind=other` |
| Chave natural | `(place_id, key)` entre métodos não `retired` → `METHOD_KEY_EXISTS` (409) com o `entity_id` vigente; `method_ref` global já existente → `METHOD_REF_ALREADY_EXISTS` (409) |
| Transição | cria `payment_method(state=active, spec_version=vigente)`; emite `payment_method.defined` |
| Conflitos | `METHOD_KEY_EXISTS` (409); `METHOD_REF_ALREADY_EXISTS` (409); `METHOD_NOTES_REQUIRED` (422) — `kind=other` sem `notes`; `SECRET_FIELD_FORBIDDEN` (422) — §11; `PLACE_INACTIVE` (409); `FORBIDDEN_PLACE` (403) |

### 6.2 `payment_method.update` — atualizar configuração

Mudança de configuração deliberada (rótulo, ordem, perfil, suspensão) —
evento `payment_method.updated`. Correção de evento **mal registrado** usa
`payment_method.correct` (§6.4) — a distinção é a mesma dos demais
contratos: `update` registra decisão de configuração; `correct` emenda um
fato registrado errado.

```json
"payload": {
  "method_ref": "pm_synth_pix",
  "state": "disabled",
  "notes": "maquininha PIX fora do ar — retorno previsto 2026-11-25",
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Corrigíveis | `label`, `sort_order`, `settlement`, `accepts_channel`, `notes`, `state` (`active ⇄ disabled` somente — `retired` é só via `retire`); campos omitidos permanecem |
| Não corrigíveis | `method_ref`, `place_id`, `key`, `kind` — alteração rejeita `METHOD_FIELD_IMMUTABLE` (422); mudança de família/nome canônico = `retire` + `define` |
| Efeito temporal | validações de §4 passam a usar o novo estado a partir do `server_timestamp` — pagamentos anteriores não são reavaliados |
| Conflitos | `METHOD_NOT_FOUND` (404); `METHOD_RETIRED` (409); `METHOD_STATE_INVALID` (422) — transição fora de `active ⇄ disabled`; `METHOD_FIELD_IMMUTABLE` (422); `SECRET_FIELD_FORBIDDEN` (422); `FORBIDDEN_PLACE` (403) |

### 6.3 `payment_method.retire` — remover do catálogo

```json
"payload": { "method_ref": "pm_synth_conta_ag", "reason": "agencia encerrou contrato de faturamento", "source": "hub" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `method_ref` em `active` ou `disabled`; `reason` obrigatório |
| Transição | `active|disabled → retired` (terminal), grava `retired_at`; emite `payment_method.retired` |
| Efeito | novas autorizações rejeitam `METHOD_INACTIVE`; autorizações `authorized` pendentes seguem o ciclo normal (§4 — settle/void/refund não revalidam catálogo); a `key` fica livre para `define` futura |
| Conflitos | `METHOD_NOT_FOUND` (404); `METHOD_ALREADY_RETIRED` (409); `FORBIDDEN_PLACE` (403) |

### 6.4 `payment_method.correct` — correção auditável

Padrão `session.correct` (`monitoring-session.md` §6): evento
compensatório `payment_method.corrected` com `supersedes_event_id`.

| Aspecto | Regra |
|---|---|
| Corrigíveis | `label`, `notes`, `sort_order`, `accepts_channel`, `settlement` — fatos de configuração registrados errados |
| Não corrigíveis | `method_ref`, `place_id`, `key`, `kind`, `state` — erro de identidade/família = `retire` + `define`; erro de estado = `update`/`retire` conforme o caso |
| Papel | somente corretor (§10) |

## 7. Extensibilidade e versionamento (aceite)

A lista é **extensível** e **versionada** por construção:

1. **Extensível:** `payment_method.define` acrescenta métodos ao catálogo
   do empreendimento a qualquer tempo; `kind=other` + `notes` cobre formas
   ainda não previstas sem alterar o schema; `accepts_channel` admite
   subconjuntos dos canais existentes sem enum novo.
2. **`version` otimista por entrada:** cada comando incrementa a `version`
   do envelope — leituras carregam a revisão exata resolvida.
3. **`spec_version` carimbado:** toda definição grava a SemVer desta spec —
   entradas de eras do contrato são distinguíveis (lineage, como
   `daily_close.spec_version` e `research-export.md`).
4. **Catálogo reconstruível em qualquer instante:** a série imutável de
   `payment_method.defined/updated/retired/corrected` por `place_id`
   permite derivar o catálogo vigente em `t` — consulta
   `GET /v1/payment_methods?place_id={p}&as_of={ts}` (§8). É a forma
   canônica de "versão da lista": não existe um número de catálogo fora da
   série.
5. **`method_ref` nunca reutilizado:** resolução histórica permanente de
   `payment.method_ref`, `receipt.payment.method_ref` e dos agregados por
   método do fechamento diário — o que está `retired` continua nomeável.

**Catálogo inicial proposto (seed):** conjunto típico aplicado por
`payment_method.define` por `place_id` no provisionamento do
empreendimento — é uma **proposta de configuração, nunca automática**:
cada entrada é um comando auditado do gerente/coordenador; o
empreendimento ativa só o que aceita.

| `key` | `label` | `kind` | `settlement` | `accepts_channel` |
|---|---|---|---|---|
| `dinheiro` | Dinheiro | `cash` | `immediate` | `null` (todos) |
| `pix` | PIX | `pix` | `immediate` | `null` |
| `cartao_debito` | Cartão de débito | `card_debit` | `immediate` | `null` |
| `cartao_credito` | Cartão de crédito | `card_credit` | `immediate` | `null` |
| `transferencia` | Transferência bancária | `bank_transfer` | `deferred` | `null` |
| `conta_agencia` | Conta da agência | `agency_invoice` | `deferred` | `["agency"]` |

## 8. Consultas de resultado (obrigatórias para F3/F4)

| Consulta | Uso |
|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) |
| `GET /v1/payment_methods?place_id={p}&state=active` | Catálogo vigente — alimenta o seletor do operador |
| `GET /v1/payment_methods?place_id={p}` | Catálogo completo (`active`/`disabled`/`retired`) — auditoria e resolução de `method_ref` histórico |
| `GET /v1/payment_methods/{method_ref}` | Estado corrente + `version` — resolução de `payment.method_ref` |
| `GET /v1/payment_methods?place_id={p}&as_of={ts}` | Catálogo vigente no instante `ts` — derivado da série (§7.4) |

## 9. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `notes`, `reason`) só no
stream **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional | `payment_method.defined/updated/retired/corrected` completos + snapshots; listagem por `place_id` | — |
| Operador (tablet) | `state=active` do seu atrativo: `method_ref`, `key`, `label`, `kind`, `settlement`, `accepts_channel`, `sort_order` | `notes`, `actor_id`, `device_id`, histórico |
| Pesquisa | Agregados por empreendimento/período: `key`, `kind`, `settlement`, mix de métodos oferecidos | `method_ref`, `notes`, `actor_id`, `device_id` |
| Pública (TV/QR/turista) | nada — o catálogo não é conteúdo de atrativo; o `label` só aparece impresso no `receipt` do próprio pagamento (projeção do documento, `receipt.md` §8) | tudo |

## 10. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `payment_method.define` | `payment_method.update` | `payment_method.retire` | `payment_method.correct` | leitura |
|---|---|---|---|---|---|
| Operador | — | — | — | não | `active` do seu atrativo |
| Gerente | emp | emp | emp | não | seu empreendimento |
| Coordenador | ter | ter | ter | sim | território |
| Admin técnico | ter | ter | ter | sim | tudo + auditoria |

Turista, agência/guia e display: nenhum comando, nenhuma leitura do
catálogo — a agência produz a transação de origem (`linked_ref`); a forma
de cobrança é configuração do empreendimento.

## 11. Nada de segredos no schema (aceite)

O catálogo declara **formas** de cobrança — nunca credenciais, contas ou
material verificável:

1. **Campos proibidos por construção:** nenhum campo deste contrato
   carrega `api_key`, `token`, `secret`, `password`, `merchant_id`,
   chave PIX (EVP/aleatória/telefone/e-mail/CPF-CNPJ de recebimento),
   número de conta ou agência bancária, PAN/dados de cartão, `qr_payload`
   estático (contém a chave de recebimento), certificados ou `webhook_*`.
   Payload contendo qualquer chave dessa família rejeita
   **`SECRET_FIELD_FORBIDDEN` (422)** — rejeição nomeada, testável, mesmo
   princípio de `LIMIT_SOURCE_FORBIDDEN` (`environmental-indicators.md`
   §6.5). Campos desconhecidos rejeitam por `additionalProperties` do
   payload, como nos demais comandos.
2. **Texto livre sob orientação:** `label` e `notes` não devem conter
   chave/conta — a chave PIX de recebimento mora no app bancário do
   empreendimento, fora do sistema (mesma regra de `receipt.md` §2.1:
   chaves PIX nunca entram nem no documento nem no evento).
3. **Consequência:** o catálogo é compartilhável e exportável sem risco
   de vazamento de credencial — não há nada sensível a vazar. `notes`
   permanece `pii`-adjacente pela regra geral de texto livre, não por
   segredo.

## 12. Decisões e divergências registradas

| # | Registro | Encaminhamento |
|---|---|---|
| D1 | Escopo do catálogo = `place_id` (o empreendimento operacional onde a cobrança ocorre); nenhum recurso `enterprise` separado é introduzido | Consistente com `payment.place_id`, com o escopo `emp` do gerente (matriz §3) e com `places` como unidade de configuração; confirmar na revisão da #89 |
| D2 | `settlement` é do método, não do pagamento: `deferred` força o ciclo `authorize → settle` (`METHOD_REQUIRES_AUTHORIZE`); `immediate` aceita os dois perfis de `payment-print-events.md` §5.2 | Operacionaliza o perfil (b) por configuração — PIX pode ser `immediate` num empreendimento e `deferred` noutro |
| D3 | `method_ref` proposto pelo cliente e globalmente único; `key` é o nome de negócio único por `place_id` | Mesmo padrão de `payment_ref`/`visit_ref`/`group_ref` — cliente conhece a referência antes da confirmação (reconciliação F4) |
| D4 | `disabled` (reversível, via `update`) × `retired` (terminal) | Suspensão operacional sem perda de histórico; remoção definitiva sem `DELETE` |
| D5 | `synthetic-dataset.md` §5.3 usa `method_ref` `pix_sint`/`card_sint`/`cash_sint` — fora do padrão `pm_*` e de um catálogo `payment_method` real | Divergência registrada; alinhar o atlas sintético a este schema na próxima revisão do dataset (fora do path desta issue) |
| D6 | Adendo à taxonomia: `payment_method` e seus eventos (`payment_method.defined/updated/retired/corrected`) não constam em `events/README.md` (#97 — §2.4 registra só o ciclo do dinheiro) | Mesmo procedimento de `receipt.md` §10 e `daily-close.md` D5: tipo proposto `payment_method`, epic dono #6, classe `operacional`; formalização na próxima revisão da taxonomia |
| D7 | Seed de §7 é proposta de configuração aplicada por comandos auditados — nenhum catálogo nasce automático | Não há backend para defaults implícitos; provisionamento do empreendimento decide o que ativar |
| D8 | `update` (decisão de configuração, gerente) × `correct` (emenda de fato mal registrado, corretor) | Mesma separação `update` × `correct` observada nos demais contratos; `correct` carrega `supersedes_event_id` |

## 13. Plano de validação

1. Revisão doc: links locais resolvidos; estrutura no padrão
   `daily-close.md`/`environmental-indicators.md`; zero artefato
   executável novo — mudança exclusivamente documental, dentro do único
   path permitido pela issue (`docs/contracts/payment-methods-config.md`).
2. Cobertura do aceite: **lista extensível** → `define`/`retire` +
   `kind=other` (§6, §3); **versionada** → `version`, `spec_version`,
   reconstrução `as_of` e `method_ref` nunca reutilizado (§7); **nenhum
   segredo ou credencial de gateway** → §11 + `SECRET_FIELD_FORBIDDEN`.
3. Aceites que viram teste da API: `METHOD_KEY_EXISTS`/`METHOD_REF_
   ALREADY_EXISTS` por chave natural; `METHOD_INACTIVE` bloqueando
   autorização nova e liberando ciclo de autorização existente;
   `METHOD_REQUIRES_AUTHORIZE` no settle direto de método `deferred`;
   `METHOD_SCOPE_MISMATCH`/`METHOD_CHANNEL_MISMATCH`; `retired`
   resolvendo para sempre e liberando `key`; dedup por
   `idempotency_key`; projeções sem `notes`/refs.
4. Revisão cruzada: `payment-print-events.md` §2/§5 (`method_ref`, dois
   perfis de settle), `receipt.md` §2.1 (bloco `payment`), `daily-close.md`
   §4/§5 (agregação por método, `open_payment`), `data-dictionary.md` §5.4
   (`method_ref` agregável), taxonomia §2.4, matriz §2/§3 (classes e
   papéis).

## 14. Fora de escopo

- Implementação de API, store de eventos ou qualquer código; alteração
  das collections PocketBase legadas — o app atual **não possui**
  collection de métodos de pagamento; nada a mapear nesta entrega.
- Gateway/PSP, maquininha integrada, emissão fiscal, integração ERP,
  antecedência, taxas/MDR e conta de destino — decisão contábil/provedor,
  `#manual` (decomposição §3).
- `payment_event`/`print_event` (6.2 — `payment-print-events.md`),
  `PrinterAdapter` (6.3 — `printer-adapter.md`), fechamento diário
  (6.4 — `daily-close.md`), ciclo de `voucher` (GAP de #5).
- Recurso `enterprise` próprio — o escopo `place_id` cobre o
  empreendimento operacional (D1, §12).
- Preços, tarifas por método, split/repasse e conciliação bancária —
  domínio financeiro fora do monitoramento turístico.
- Cartografia/DRP — domínio separado.

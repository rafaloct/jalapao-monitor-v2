# PLANO-PAGAMENTOS-SPLIT.md — Módulo de Pagamentos Território Jalapão

> Status: **PROPOSTA v1 para curadoria** (2026-12-08); gate CNPJ atualizado em
> 2026-12-18 (ver abaixo — split real segue **não** validado)
> Escopo: cardápio, diária e ticket comercial para contratantes do território
> (restaurantes, pousadas, atrativos privados), com split Mercado Pago
> (`application_fee` via Payments API `/v1/payments` = 1% taxa de gestão
> monetária) + registro de pagamentos externos. **Não-exclusivo por desenho.**
> Revisão: agente curador (`ops/agent/curador.sh`, cron tmux) + gate humano
> nos pontos marcados `#curador` / `#manual`.

> **Atualização 2026-12-18 — gate `PAY-CNPJ` (parcial):** CNPJ ativo
> `70.750.195/0001-72` — ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA,
> fantasia TRIOVIA, ME, Palmas/TO, situação ATIVA desde 07/12/2026. Conta
> Mercado Pago PJ (`adm@triovia.org`) criada, aplicação de produção
> "Jalapao Monitor" (Checkout Pro) ativada, MCP oficial conectado e webhook
> de produção configurado para
> `https://jalapao-pay.ipexdesenvolvimento.cloud/webhooks/mp`
> (tópicos `payment`/`order`). **Resíduo do gate (não concluído):** o trio de
> credenciais (`PAYAPI_MP_CLIENT_ID` / `PAYAPI_MP_CLIENT_SECRET` /
> `PAYAPI_MP_WEBHOOK_SECRET`) ainda **não** foi aplicado ao `pay-api` — a
> troca é conjunta, com backup, re-OAuth do seller sob a aplicação PJ e
> pagamento real + estorno/conciliação, tudo pendente. Split segue
> `false`/não validado (`application_fee`/`marketplace_fee` real não
> liberado; a aplicação Checkout Pro ativada, por si só, não valida o split
> D1) e mock/sandbox ≠ Mercado Pago real.

---

## 1. Princípios invioláveis

1. **Não-exclusividade real**: todo fluxo de pagamento tem caminho `external`
   (registro contábil + confirmação manual) funcionalmente equivalente ao
   caminho Mercado Pago. Contratante nunca é obrigado a conectar MP; pode
   desligar `payments_mode` a qualquer momento sem perda de dados.
2. **Zero conflito com ticket/voucher normativo**: nosso ticket comercial
   (`TLP1`) é namespace, assinatura e identidade visual **distintos** do
   Voucher Único (Lei 154/2017 Mateiros), do ticket TTS (LC 003/2026 +
   Dec 099/2026) e do Voucher Digital estadual (IN Sectur 002/2022).
   Scanner só aceita payload `JLPAY1:` com assinatura Ed25519 própria —
   qualquer outro QR é rejeitado silenciosamente como "não é ticket nosso".
   O ticket **nunca** afirma satisfazer exigência normativa (TTS/voucher)
   e **nunca** bloqueia acesso — Dec. 099/2026 art. 11, §2º proíbe impedir
   livre trânsito por inadimplemento; registramos, não barramos.
3. **LGPD**: nenhum dado pessoal do turista no ticket (só nonce, lugar,
   produto, janela de validade). Nome/CPF ficam só no MP, nosso sistema
   guarda `payment_id` opaco.
4. **Dinheiro separado**: credenciais MP, tokens OAuth e chaves privadas de
   assinatura moram no `pay-api` (env + Fernet), **nunca** no PocketBase
   em claro nem no repo.
5. **Contrato MP fixo (REVISADO após pesquisa MCP+docs 2026-12-08)**:
   **Payments API `/v1/payments` + `application_fee`, PIX-first** —
   pay-api cria payment com `payment_method_id: pix` → resposta traz
   `point_of_interaction.transaction_data.qr_code` + `qr_code_base64` →
   tablet exibe o QR PIX na tela → turista paga de **qualquer banco**
   (não precisa de conta MP!) → confirmação via webhook.
   Justificativa sobre as alternativas:
   - Orders API (app existente `App-Checkout-Transparente-*`): **split
     ainda não documentado** — `integration_data.sponsor.id` não substitui
     retenção de comissão (doc oficial de migração). NÃO usar p/ split.
   - Checkout Pro (`marketplace_fee` em preference ou Orders type=online):
     exige app novo no Dev Dashboard (MCP `create_application` recusado:
     connector sem OAuth owner) + redirect hosted — pior UX em campo que
     PIX QR direto. Fallback futuro se quisermos cartão sem tokenização.
   - Payments API cobre cartão também (token via MercadoPago.js/Brick —
     fase 2). PIX v1 resolve 90% do campo: rural TO paga por PIX.
   App usado: `App-Checkout-Transparente-20261107-c63786dc72` (appid
   7302012936068082, Checkout API/orders, homologated, eligible p/ test
   automation) — OAuth mp-connect funciona por client_id independente
   do produto declarado; payments criados com access_token DO SELLER.

## 2. Arquitetura

```
Tablet Flutter (offline-first)                Turista (no balcão / próprio celular)
  │ pedido/reserva/ticket                          │ escaneia QR PIX na tela do tablet
  │                                                ▼
  ▼ cria order (pay-api / PB)                PIX Mercado Pago (qualquer banco)
PocketBase :8090 ◄──── pay-api ──── Payments API (/v1/payments) ────► Mercado Pago
  ▲                    ▲ webhook payment (/webhooks/mp)                      │
  │                    │ atualiza status + emite TLP1 ◄──────────────────────┘
  └──── sync 30s ◄─────┘
```

- **`pay-api`** — FastAPI (mesmo padrão `api/` + GCP-3B), container Dokploy
  `jalapao-pay` no projeto `jalapao-monitor`, domínio
  `jalapao-pay.ipexdesenvolvimento.cloud` (Traefik TLS automático).
  Responsabilidades: OAuth mp-connect, criação de orders via Payments API
  `/v1/payments` (PIX-first com `application_fee`, fallback futuro em
  Checkout Pro/Cartão), recepção de webhooks (validação de assinatura MP),
  emissão de ticket TLP1 (Ed25519), ledger de taxa 1%, refresh de tokens
  seller (validade ~6 meses).
- **PocketBase** — source of truth consumido pelo app: collections
  `payment_accounts`, `payment_orders`, `payment_events`, `tickets`,
  `menu_items`, `menu_orders`, `ticket_products`. Regras: contratante lê só
  o próprio `place_id`; escrita só via pay-api (admin token server-side).
- **Espelho auditoria**: eventos de pagamento vão também ao pipeline sombra
  (Pub/Sub `jalapao-ingest` → Firestore append-only) — mesma trilha CLPI,
  sem PII.

## 3. Modelo de dados (novas collections)

| Collection | Campos-chave | Notas |
|---|---|---|
| `payment_accounts` | place_id, mp_user_id, access_token_enc, refresh_token_enc, token_expires_at, consent_terms_version, status | tokens Fernet-encrypted; opt-in por contratante |
| `payment_orders` | place_id, module (`cardapio`/`diaria`/`ticket`), amount_cents, fee_cents, mp_preference_id, mp_payment_id, external_reference, status (`draft→awaiting→paid|external_confirmed|cancelled|refunded`), method (`mp_link`/`external`) | `external_confirmed` = caminho sem MP |
| `payment_events` | order_id, topic, mp_id, raw_hmac_sha256, received_at | append-only, trilha webhook |
| `tickets` | ticket_id, place_id, order_id, payload (JLPAY1:...), signature_ed25519, issued_at, valid_until, used_at, used_by_device | assinatura pela chave do place (pay-api) |
| `menu_items` | place_id, name, description, price_cents, category, photo, active | cardápio |
| `menu_orders` | place_id, order_id (→payment_orders), items_json, table_ref, status (`open→sent→paid→served`) | comanda |
| `ticket_products` | place_id, name, price_cents, valid_hours, active | ex.: "Entrada adulto", "Diária fervedouro" |

`places` ganha: `payments_mode` (`off|external|mp_link`), `ticket_pubkey`
(chave pública Ed25519 do place para verificação offline).

## 4. Fluxos por módulo

### 4.1 Cardápio (`module=cardapio`, place tipo `restaurante`)
1. Contratante cadastra `menu_items` (app ou Hub).
2. Atendente abre `menu_order` (mesa/comanda), adiciona itens.
3. Cobrança: app chama pay-api → cria `payment_orders` + pagamento PIX em
   `/v1/payments` (com `application_fee`) → exibe o QR PIX nativo na tela.
4. Turista escaneia e paga via PIX no app de qualquer banco.
5. Webhook `payment` → order `paid` → comanda `paid` → cozinha/atendente
   vê no próximo sync.
6. **Modo external**: cliente paga em dinheiro/PIX próprio do restaurante →
   atendente toca "Confirmar pagamento externo" → `external_confirmed`.

### 4.2 Diária (`module=diaria`, place tipo `pousada`)
1. Na `reservation` existente (PlaceReservationScreen), ação "Cobrar
   diária/pacote" → payment link com valor = diária × noites (editável).
2. Mesmo pipeline 3–6. No checkout da hospedagem, `daily_closes`
   (RES-01) já concilia: pagamentos MP entram como método `mercado_pago`,
   externos como `dinheiro`/`pix_externo`.

### 4.3 Ticket (`module=ticket`, atrativo privado)
1. `ticket_products` do atrativo (ex.: "Entrada Fervedouro X — R$ 20").
2. Venda → order → pagamento (link QR ou external) → pay-api emite
   ticket `TLP1` assinado → QR renderizado no tablet + opcional envio.
3. Verificação: app (qualquer tablet credenciado do place) lê QR → checa
   `JLPAY1:` + Ed25519 com `ticket_pubkey` do place (já no device via
   sync) → `used_at` marcado offline, reconcilia no sync.
   **Proteções anti-conflito**:
   - Payload prefixado `JLPAY1:` (nunca `VOUCHER`, `TTS`, `JALAPAO` oficial)
   - Impresso/tela com selo "COMPROVANTE COMERCIAL — não é voucher
     oficial nem comprovante TTS"
   - Scanner rejeita silenciosamente QR de outros namespaces
   - Ticket NÃO requerido para entrada se o lugar usa voucher normativo —
     os dois podem coexistir (nosso ticket = ingresso do atrativo privado;
     voucher = exigência municipal/estadual separada)

### 4.4 Genérico (`module=generico`)
Cobrança avulsa de valor livre — artesanato, passeio, fee de guia.

## 5. Taxa de gestão monetária (1%)

- `application_fee` em `/v1/payments` = `round(amount × 0.01)` (configurado por
  `PAYAPI_PLATFORM_FEE_BPS = 100`) — cobrado do repasse ao vendedor **após**
  a taxa MP; quando a conta integradora ainda não tem split habilitado,
  `pay-api` registra `platform_fee_cents` para conciliação e reenvia sem
  `application_fee` na fonte.
- Conta receptora: conta MP **dona do application** (integrador). Em
  produção o modo marketplace/split exige conta formalizada — **GATE
  `PAY-CNPJ` (#manual)**: sub-gate CNPJ/conta PJ/aplicação/webhook cumprido
  em 2026-12-18 (CNPJ ativo `70.750.195/0001-72`, ver atualização no topo);
  até aplicar o trio de credenciais ao `pay-api` (troca conjunta com backup
  + re-OAuth do seller) e validar pagamento real + estorno, segue sandbox/
  mock e produção em modo `external` (sem split real — split `false`/não
  validado) ou link direto para conta MP do próprio contratante.
- Ledger `payment_orders.fee_cents` somado por período = extrato da taxa;
  em modo external, fee = 0 (não cobramos sobre o que não processamos —
  decisão #curador: cobrar 1% faturado à parte sobre external? default:
  NÃO, simplicidade de campo).
- Tokens seller OAuth: ~6 meses de validade → pay-api renova via
  `refresh_token` agendado + alerta ao Hub se expirar.

## 6. Segurança e fraude

- Webhook: validar `x-signature` MP (HMAC manifest) + fetch do payment
  pela API (nunca confiar só no body) + idempotência por `mp_id`.
- `payment_accounts` tokens: Fernet com `PAYAPI_FERNET_KEY` no env do
  compose (Secret Manager → Dokploy env, mesmo padrão do MDM).
- QR do ticket: Ed25519, nonce 96-bit, `exp` curto (default 24h ou
  janela do produto), `place_id` bound — impede replay cruzado.
- Estorno/cancelamento: estado `refunded` via webhook; ticket `used_at`
  não pode ser setado após refund (checagem na emissão E na validação).
- RBAC: só `agente_arrecadador` do place vê orders do place; gestor
  público NÃO vê dados comerciais privados (separação Dec. 099/2026).

## 7. Não-conflito normativo (análise dedicada)

| Normativo | O que exige | Por que não conflitamos |
|---|---|---|
| Voucher Único Lei 154/2017 (Mateiros) | talonário 3 vias + dados turista via SEDEMATUR | Nosso ticket não é voucher; não coletamos PII do turista; atrativo que usa voucher continua usando |
| TTS LC 003/2026 + Dec 099/2026 | ticket oficial c/ QR próprio, isenções, canais SEDEMATUR; eficácia ≥ 01/01/2027 (liminar TJTO) | `tts_enforcement_enabled=false` por tenant; nosso QR é comercial e rotulado; scanner não aceita formato TTS e vice-versa |
| Voucher Digital IN Sectur 002/2022 | agendamento portal estadual p/ 4 atrativos | Integração futura opcional; nosso ticket não substitui agendamento |
| Dianópolis Lei 1558/2023 | Voucher Único local + ISSQN 3% + FUMTUR 1% via DAM | Multi-tenant por município; tenant `dianopolis` pode ter módulo fiscal próprio — fora do escopo v1 |
| Dec. 099/2026 art. 11 §2º | proíbe barrar trânsito/sancionar por inadimplemento | Ticket comercial é venda do atrativo privado; app nunca bloqueia acesso — só registra/valida |

## 8. Sandbox → produção

1. **Sandbox agora** (MCP `mercadopago`): application `Jalapao Pay`
   (checkout_pro, self_developed), test users seller+buyer, webhook
   sandbox → pay-api staging. Fluxo E2E: OAuth seller → preference →
   pagamento teste → webhook → ticket emitido → verificação offline.
2. **Produção** (`#manual`): CNPJ TrioVia ativo (`70.750.195/0001-72`,
   ATIVA desde 07/12/2026) → conta MP PJ (`adm@triovia.org`) criada →
   aplicação de produção "Jalapao Monitor" (Checkout Pro) ativada, MCP
   conectado e webhook prod
   `https://jalapao-pay.ipexdesenvolvimento.cloud/webhooks/mp`
   (`payment`/`order`) configurado — feito em 2026-12-18. **Pendente p/
   liberar split real:** aplicar o trio de credenciais prod ao `pay-api`
   em troca conjunta (backup + re-OAuth do seller; credenciais em cofre/
   Secret Manager, nunca no repo) e validar pagamento real + estorno/
   conciliação. Até lá split segue `false`/não validado e
   mock/sandbox ≠ Mercado Pago real.

## 9. Plano de execução (fila)

| Item | Escopo | Depende |
|---|---|---|
| PAY-1 | pay-api skeleton: compose Dokploy + domínio + health + Fernet | — |
| PAY-2 | OAuth mp-connect: /connect → callback → payment_accounts criptografado | PAY-1 |
| PAY-3 | Orders + preferences + webhook + ledger fee 1% | PAY-2 |
| PAY-4 | Ticket TLP1: emissão Ed25519 + payload + imagem QR + verificação offline no app | PAY-3 |
| PAY-5 | Cardápio: menu_items/menu_orders + fluxo cobrança | PAY-3 |
| PAY-6 | Diária: ação cobrar na reserva + conciliação daily_closes | PAY-3 |
| PAY-7 | Hub: painel orders/tickets do place + status webhook | PAY-3 |
| PAY-8 | Sandbox E2E via MCP + quality_evaluation + evidências | PAY-4..7 |
| PAY-CNPJ | Gate manual: CNPJ/conta PJ/app/webhook feitos (2026-12-18); falta trio de credenciais no `pay-api` + re-OAuth + pagamento real/estorno p/ split real | humano |
| CUR-1 | Curador: script + cron + revisão das decisões deste plano | — |

## 10. Decisões curadas (`docs/decisions/CURADORIA-2026-12-08.md`)

- D1: Payments API `/v1/payments` + `application_fee`, PIX-first (QR PIX nativo na tela; Checkout Pro apenas como fallback futuro p/ cartão) — justificativa §1.5 (`APROVADO_COM_RESSALVA`)
- D2: pay-api dedicado Dokploy (não extensão do ingest-api Cloud Run) — separação do caminho do dinheiro + independência do PR #159 (`APROVADO`)
- D3: fee 1% só no caminho MP (`paid`), external sem cobrança (v1) — simplicidade e não-exclusividade (`APROVADO`)
- D4: ticket `JLPAY1:` Ed25519 por place, verificação offline no device (auto-provisionado sem exigir OAuth MP) — vs assinatura central online rejeitada (`APROVADO_COM_RESSALVA`)
- D5: `payments_mode` por place com default `off` (opt-in) — nunca ligar cobrança por padrão (`APROVADO`)
- D6: Gate produção split real condicionado a CNPJ TrioVia (`PAY-CNPJ`) — CNPJ ativo em 2026-12-18 (`70.750.195/0001-72`); resíduo `BLOQUEAR` (ação humana): trio de credenciais no `pay-api` + re-OAuth + pagamento real/estorno; split `false`/não validado

## 7. Decisão comercial Rafael 2026-12-20 (#160)

Registrado como decisão de Rafael em 2026-12-20. **Não** liga split,
produção nem cobrança real: go-live continua gate expresso, com seller/
atrativo real, validação em campo e modelo contábil/NF validado pelo
contador (ver ressalvas abaixo).

### 7.1 Atrativo com conta Mercado Pago (seller próprio)

- Taxa da TrioVia: **1% líquido sobre o movimentado**, considerando as
  taxas atuais da conta Mercado Pago — ou seja, o 1% é o que a TrioVia
  deve receber líquido; o cálculo do `application_fee`/repasse precisa
  absorver/considerar as tarifas MP vigentes na conta para atingir esse
  líquido, e não presumir que 1% bruto sobre o valor da venda equivale ao
  líquido. A fórmula exata (base de cálculo, arredondamento, quem absorve
  tarifa de Pix/cartão, estorno e chargeback) é **[CONFIRMAR]** na
  implementação com as tarifas reais da conta PJ e validação do contador.
- Caminho técnico segue o §1/§5 (Payments API + `application_fee`, ledger
  de conciliação); a prova de dinheiro real de 2026-12-19 foi com split
  desligado e não valida esta taxa em produção.

### 7.2 Atrativo sem conta Mercado Pago (checkout acumulado TrioVia)

- Padrão: o atrativo sem conta MP fica no **checkout acumulado da
  TrioVia** (cobrança na conta TrioVia, repasse posterior ao atrativo),
  com prazo de transferência escolhido no cadastro:
  - **7 dias: 2,5%**
  - **15 dias: 1,75%**
  - **30 dias: 1%**
- Confirmado por Rafael em 2026-12-20: esses percentuais por prazo
  **substituem** a taxa de 1% líquido do §7.1 — **não somam** a ela
  (ex.: 30 dias = 1% total, não 1% + 1% = 2%). Ainda **[CONFIRMAR]**: base de cálculo (bruto movimentado ou
  líquido após tarifas MP), marco inicial da contagem do prazo (pagamento
  confirmado? fechamento do período?), dia útil × corrido, valor mínimo de
  repasse e tratamento de estorno/chargeback após o repasse.
- Modelo contábil/NF **[CONFIRMAR contador]**: no checkout acumulado a
  TrioVia recebe valor de terceiro — definir se é receita própria ou
  repasse/transitória, quem emite NF ao turista (atrativo × TrioVia), NF da
  taxa da TrioVia, retenções e escrituração do saldo a repassar. Nada aqui
  presume alíquota ou enquadramento.

### 7.3 Regime tributário definido com o contador

- **Fator R com 28% definido** (decisão Rafael/contador registrada em
  2026-12-20): a folha deve corresponder a pelo menos 28% da receita para
  o enquadramento pretendido no Simples Nacional. Percentual e efeito
  prático a confirmar na escrituração com o contador; este documento não
  fixa anexo, alíquota efetiva nem obrigação acessória.
- Pendências que seguem com o contador/Rafael: NFS-e Palmas e item da
  LC 116, banco PJ/Pix CNPJ/e-CNPJ, alvará/inscrição municipal e o modelo
  contábil/NF do §7.2.

### 7.4 Mensalidade do piloto e aluguel de tablet

- Mensalidade do piloto: **R$ 600/mês por atrativo**, definida por Rafael
  em 2026-12-20. É receita recorrente do serviço, separada das taxas
  transacionais dos §7.1–§7.2 (não substitui nem soma automaticamente a
  elas; contrato define vencimento, reajuste e inadimplência).
- Tablets por conta do atrativo. Alternativa opcional: **aluguel de
  tablet da TrioVia a R$ 250/mês por unidade**, registrado no contrato
  (quantidade, responsabilidade por dano/perda, troca e devolução a
  definir no termo).
- Implantação opcional de R$ 3.000 segue conforme
  `docs/operations/PILOT_PLAN.md` §2/§7.
- Estes valores ficam registrados nestes documentos internos do repo;
  publicação em site ou material externo segue gate expresso de Rafael.


### 7.5 Implementação checkout acumulado (2026-12-20, #160)

Autorizado por Rafael em 2026-12-20. Implementado no pay-api:
`method=triovia_checkout` + `payout_term_days` 7/15/30 (taxa 2,5%/1,75%/1%
substitui o 1%, sem `application_fee`, cobrança na conta coletora TrioVia via
`PAYAPI_TRIOVIA_COLLECTOR_TOKEN`, fail-closed 503 sem token). Webhook `paid`
agenda `payout_due_at = paid_at + prazo`; ledger expõe `payout_by_term`,
pendente/vencido/repassado/estornado; estorno antes do repasse cancela
(`cancelled_refund`), depois marca `refund_after_payout` (clawback manual);
`POST /orders/{ref}/mark-payout-paid` só registra repasse já feito fora do
sistema (não move dinheiro) e só após vencimento. Base de cálculo adotada:
bruto movimentado, prazo corrido desde pagamento confirmado — **[CONFIRMAR
contador]** junto com NF/NFS-e, modelo transitório × receita e chargeback.
Go-live real exige token coletor PJ no ambiente, deploy com backup/rollback e
primeiro atrativo cadastrado; nenhum dinheiro real novo foi movido na prova.

### 7.6 Extrato transparente e custo total (2026-12-25, #160)

`GET /orders/statement?place_id=&since=&until=` decompõe cada cobrança em
bruto, tarifa Mercado Pago (e quem a paga), taxa TrioVia, líquido e repasse; o
painel `/pagamentos` mostra o mês corrente. Descreve o comportamento atual do
código, sem mudar preço nem mover dinheiro:

- `external`: taxa zero, valor direto ao atrativo.
- `mp_link`: tarifa MP sai do atrativo; taxa TrioVia incide sobre o **bruto**
  (o "1% líquido" do §7.1 continua **[CONFIRMAR]**).
- `triovia_checkout`: a tarifa MP sai da conta coletora TrioVia; o atrativo
  recebe bruto menos a taxa do prazo.
- Tarifa MP vem de `fee_details` no webhook (coluna nova `mp_fee_cents`).
  Sem informação fica `null` e o líquido aparece como "a confirmar".
- Repasse vencido aparece sempre, mesmo de meses anteriores.
- Correção no ledger: `platform_fee_pending_cents` somava a taxa do checkout
  acumulado, já descontada do repasse; agora só conta `mp_link` sem split.

Custo mensal TrioVia (`python -m app.custo_total`, em `ops/pay-api`), com 100%
do bruto no meio indicado. Volumes **sintéticos**; não inclui tarifa MP nem
implantação:

| Cenário sintético | Bruto/mês | Fixo | Só external | 30 dias (1%) | 15 dias (1,75%) | 7 dias (2,5%) |
|---|---|---|---|---|---|---|
| pequeno, 1 tablet(s) | R$ 5.000 | R$ 850 | R$ 850 (17,0%) | R$ 900 (18,0%) | R$ 938 (18,8%) | R$ 975 (19,5%) |
| medio, 1 tablet(s) | R$ 20.000 | R$ 850 | R$ 850 (4,2%) | R$ 1.050 (5,2%) | R$ 1.200 (6,0%) | R$ 1.350 (6,8%) |
| grande, 2 tablet(s) | R$ 80.000 | R$ 1.100 | R$ 1.100 (1,4%) | R$ 1.900 (2,4%) | R$ 2.500 (3,1%) | R$ 3.100 (3,9%) |

O peso está no valor fixo: no cenário pequeno, mensalidade e um tablet já
custam 17% do bruto sem nenhuma taxa. Teto agregado por porte: **[CONFIRMAR
Rafael/contador]**.

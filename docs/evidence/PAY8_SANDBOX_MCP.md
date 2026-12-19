# Evidências PAY-8 — Sandbox Mercado Pago via MCP (`#168`)

- **Data:** 2026-12-17
- **Base:** `main` @ `a89bb28`
- **Issues vinculadas:** [#168](https://github.com/rafaloct/jalapao-monitor-v2/issues/168) (`PAY-8`), [#165](https://github.com/rafaloct/jalapao-monitor-v2/issues/165) (`PAY-5`), [#166](https://github.com/rafaloct/jalapao-monitor-v2/issues/166) (`PAY-6`)
- **Especificação:** [`PLANO-PAGAMENTOS-SPLIT.md`](../payments/PLANO-PAGAMENTOS-SPLIT.md) e [`CURADORIA-2026-12-08.md`](../decisions/CURADORIA-2026-12-08.md)

---

## 1. Conexão OAuth MCP e diagnóstico de gateway

- O gateway remoto `mcp.ipexdesenvolvimento.cloud` falhou no Dynamic Client Registration do Mercado Pago (`HTTP 400: redirect_uri not in allowed list`) porque o servidor OAuth oficial (`https://mcp.mercadopago.com`) exige `redirect_uri` em loopback (`127.0.0.1` / `localhost`).
- Conectado o servidor local `mercadopago-oauth` via `mcp-remote` (`https://mcp.mercadopago.com/mcp`, callback `127.0.0.1`) autenticado com a conta dona da aplicação (`Owner ID: 643850371`).

---

## 2. Resultados das chamadas ao MCP `mercadopago` (OAuth ativo)

| Ferramenta MCP | Parâmetros | Resultado | Evidência observada |
|---|---|---|---|
| `mercadopago__application_list` | — | **PASS** | 2 apps (`7302012936068082` e `8592675383485097`), ambos `Checkout API (integrated API: orders)`, `Homologated (payments scope): yes`, `Eligible for test user automation: yes` |
| `mercadopago__create_test_user` (`seller` / `buyer`) | `site_id="MLB"` | **PASS** | Test users ativos: `seller` (`3911070485`) e `buyer` (`3911210231`), além do test seller automático da aplicação (`3806474440`, `seller app ID 1019581599040346`) |
| `mercadopago__quality_checklist` | `application_id="7302012936068082"` | **PASS** | Checklist obtido (`payer.email`, `payer.last_name` etc.) |
| `mercadopago__notifications_history` | `application_id="7302012936068082"` | **PASS** | `Webhook System Status: Healthy` — 5 notificações (3 `payment`, 2 `mp-connect`), **5/5 HTTP 200 (100%)**, média **832,80 ms**, 0 falhas |
| `mercadopago__get_credentials` | `application_id="7302012936068082"` | **PASS** | Credenciais de sandbox carregadas **exclusivamente em memória** para o teste (nenhum segredo persistido ou logado) |
| `mercadopago__quality_evaluation` | `application_id="7302012936068082"`, `order_id="ORDTST01MA282MN12SXJQ2R3YSXGS19G"`, `lang="pt"`, `site_id="MLB"` | **EXECUTADO (36 / min 73)** | Avaliação real concluída (`homologationApprove: false`); detalhamento na §5 |

---

## 3. Testes Sandbox ao vivo e suítes locais (`PAY-5`, `PAY-6`, `PAY-8`)

| Verificação | Resultado | Evidência |
|---|---|---|
| Identidade sandbox (`GET /users/me` com token `Test (Sandbox)`) | **PASS** | HTTP 200, `id=3806474440`, `site_id=MLB` |
| Orders API Sandbox (`POST https://api.mercadopago.com/v1/orders`, PIX `50.00`) | **PASS** | HTTP 201, `order_id=ORDTST01MA282MN12SXJQ2R3YSXGS19G`, `status=action_required` |
| `ops/pay-api` in-process → `POST /v1/payments` com token `APP_USR-` da Orders API | **DIVERGÊNCIA CONHECIDA** | HTTP 502 / MP 401 (`Unauthorized use of live credentials`): o app `7302012936068082` tem produto `Checkout API (integrated API: orders)` e credencial sandbox `APP_USR-`, enquanto `pay-api/app/mp.py` chama `Payments API /v1/payments` (que requer credencial `TEST-` de Payments API) |
| `ops/pay-api` in-process (`PAY-5` `cardapio` + `PAY-6` `diaria` `external` + `/orders/ledger` + ticket `JLPAY1:` Ed25519) | **PASS** | `cardapio` R$ 45,00 + `diaria` R$ 350,00 (`external_confirmed`, `total_gross_cents=39500`, `fee=0`); `JLPAY1:` assinado e verificado (`verified=True`) |
| `ops/pay-api` (`pytest -q`) | **PASS** | `30 passed in 0.71s` (atualizado para **34 passed in 1.42s** no [PR #313](https://github.com/rafaloct/jalapao-monitor-v2/pull/313) com `statement_descriptor` + HMAC `data.id.lower()`) |
| Orders API Sandbox + `statement_descriptor` (`POST /v1/orders`, PIX `50.00`) | **REJEITADO PELO SCHEMA ORDERS PIX** | HTTP 400 `unsupported_properties` tanto na raiz (`$.statement_descriptor`) quanto em `$.transactions.payments[0].statement_descriptor` (`additionalProperties not allowed`). Confirma que `statement_descriptor` em `/v1/orders` PIX não é aceito pelo endpoint; o campo existe nativamente em `Payments API /v1/payments` (D1) e via *"Nome para extratos"* na conta MP. |
| App Flutter (`test/services/payments`, `test/services/enterprise`, `test/services/catalog`, `charges_today_screen_test`, `entrance_charge_sheet_test`, `sales_actions_test`) | **PASS** | `86 passed` |
| Serviço público `https://jalapao-pay.ipexdesenvolvimento.cloud/health` | **PASS** | HTTP 200 `{"status":"ok","db":"up"}` (`jalapao-pay` e `jalapao-pay-staging` `done` no Dokploy) |
| Staging `https://pay-staging.ipexdesenvolvimento.cloud/health` | **PASS** | HTTP 200 `{"status":"ok","db":"up"}` |

---

## 4. Validação E2E ao vivo na Payments API Sandbox (Opção A — contrato D1)

Com autorização do mantenedor (**Opção A**), foi criada uma aplicação sandbox dedicada à **Payments API** (`/v1/payments`), mantendo intacto o app de produção `7302012936068082`:

- **Aplicação sandbox dedicada (`mercadopago__create_application`):** `JalapaoMonitorPaymentsSandbox` (`application_id: 1355827679697230`, `product: checkout_api`, `integrated_api: payments`, `product_id: 24`, `site_id: MLB`, `Owner ID: 643850371`).
- **Webhook sandbox configurado (`mercadopago__save_webhook`):** `callback_sandbox = https://pay-staging.ipexdesenvolvimento.cloud/webhooks/mp`, `topics = ["payment"]` (somente ambiente sandbox do app `1355827679697230`; segredo não persistido).
- **Criação PIX ao vivo via código do [PR #313](https://github.com/rafaloct/jalapao-monitor-v2/pull/313) (`ops/pay-api/app/mp.py`):**
  - Credencial `Test (Sandbox)` com prefixo `TEST-` obtida via `get_credentials` **exclusivamente em memória** (nunca logada ou gravada).
  - Chamada `mp.create_pix_payment` (`POST /v1/payments`, R$ 50,00, `statement_descriptor="JALAPAO MON"`, `payer.email` sintético padrão do `pay-api`): **PASS** — `payment_id = 1357283849`, `status = pending` (`pending_waiting_transfer`), **`has_qr_code = true`**.
  - Chamada `mp.get_payment` (`GET /v1/payments/1357283849`): **PASS** — `status = pending`.
  - **Achado operacional registrado:** com token `TEST-` na Payments API, endereços `@testuser.com` retornaram HTTP 403 `code 4390` (`Payer email forbidden`); o e-mail sintético padrão já adotado pelo `pay-api` (`turista@ipexdesenvolvimento.cloud`) foi aceito normalmente.
- **Entrega real do webhook (`mercadopago__notifications_history` em `1355827679697230`):** **PASS** — `1/1` notificação `payment` entregue em `https://pay-staging.ipexdesenvolvimento.cloud/webhooks/mp` com **HTTP 200 (100% sucesso, média 1192,00 ms, `Webhook System Status: Healthy`)**.
- **Limite documentado do `mercadopago__quality_evaluation` para Payments API:** chamadas `quality_evaluation(application_id="1355827679697230", payment_id=1357283849)` retornaram `Failed to Create quality evaluation` porque, conforme documentação oficial do Mercado Pago (`developers/pt/support/38022`), a medição de qualidade de **Payments API** exige um **`payment_id` de produção** (`Homologated (payments scope): no` no app sandbox novo) — etapa condicionada ao gate humano `D6 / PAY-CNPJ` (`PRODUCTION_ALLOWED=NO`).

---

## 5. Resultado do `mercadopago__quality_evaluation` em Orders API (`36 / 73`) e pendências objetivas

Blocos **aprovados (`complete`)**:
- **Experiência de compra** (logos oficiais, mensagens de resposta, aprovado/recusado, cancelamento)
- **Segurança** (SSL / TLS)
- **Escalabilidade** (manual, logs)
- **Conciliação financeira** (`Relatório "Liberações"`, `Relatório "Dinheiro em conta"`, `Referência externa única`)
- Em **Aprovação dos pagamentos**: `741 Informações sensíveis na referência externa` (`complete`)
- Em **Transacional**: `61 E-mail do comprador` (`complete`, peso 36), `117`, `743`, `744` (`complete`)

Únicos **2 itens pendentes (`mandatory_strong`)** para atingir **100/100** (mínimo 73) na avaliação Orders API (`7302012936068082`):

1. **`107` (`weight: 36`) — `Descrição - Fatura do cartão` (`statement_descriptor`):**
   - **Código corrigido em [PR #313](https://github.com/rafaloct/jalapao-monitor-v2/pull/313)** (`agent/pay-statement-descriptor`): `ops/pay-api/app/config.py` adiciona `PAYAPI_MP_STATEMENT_DESCRIPTOR` (padrão `"JALAPAO MON"`) e `ops/pay-api/app/mp.py` envia `statement_descriptor` (`.strip()[:22]`) em `POST /v1/payments` (contrato canônico D1), além de normalizar `data_id.lower()` no manifest do HMAC de webhooks (`ops/pay-api/app/routers/webhooks.py`).
   - **Achado ao vivo em Orders API Sandbox:** `POST /v1/orders` (PIX) rejeitou `statement_descriptor` com HTTP 400 `unsupported_properties` (tanto na raiz quanto em `transactions.payments[0]`). Logo, em Orders API (`7302012936068082`), o item `107` depende de preencher **"Nome para extratos"** diretamente nas configurações da conta Mercado Pago.
2. **`998` (`weight: 28`) — `Notificações`:**
   - No app **Payments API** (`1355827679697230`, Opção A), o webhook `payment` em `https://pay-staging.ipexdesenvolvimento.cloud/webhooks/mp` já foi configurado e entregue ao vivo com **HTTP 200 (1/1)**.
   - No app **Orders API** (`7302012936068082`), `save_webhook` **não** foi executado (`PRODUCTION_ALLOWED=NO`) para proteger os webhooks ativos de produção (`payment` + `mp-connect`, 5/5 HTTP 200) e evitar rotação da assinatura secreta `x-signature`.

---

## 6. Estado atual de `#168` (`PAY-8`) e próximo marco (`D6 / PAY-CNPJ`)

1. **Escopo técnico de sandbox (`PAY-8`) validado fim-a-fim:**
   - Código do `pay-api` (`POST /v1/payments` PIX + `statement_descriptor` + `GET /v1/payments/{id}` + HMAC normalizado) testado ao vivo com token `TEST-` (`1357283849`) + QR PIX real + entrega real de webhook HTTP 200 no `pay-staging` (`1355827679697230`).
2. **Medição formal de qualidade (`quality_evaluation`) em Payments API (`developers/pt/support/38022`):**
   - Aguarda o primeiro `payment_id` com **credenciais de produção** da
     aplicação PJ no `pay-api` (resíduo do gate `D6 / PAY-CNPJ` abaixo).
3. **Atualização 2026-12-18 — sub-gate CNPJ/conta/aplicação/webhook:**
   - CNPJ ativo `70.750.195/0001-72` (ANTRANPOTECH SOLUCOES E PROJETOS
     TRIO VIA LTDA, fantasia TRIOVIA, ME, Palmas/TO, ATIVA desde
     07/12/2026); conta Mercado Pago PJ (`adm@triovia.org`) criada;
     aplicação de produção "Jalapao Monitor" (Checkout Pro) ativada; MCP
     oficial conectado; webhook de produção configurado para
     `https://jalapao-pay.ipexdesenvolvimento.cloud/webhooks/mp`
     (tópicos `payment`/`order`).
   - **Não aplicado/validado:** o trio `PAYAPI_MP_CLIENT_ID` /
     `PAYAPI_MP_CLIENT_SECRET` / `PAYAPI_MP_WEBHOOK_SECRET` ainda não foi
     aplicado ao `pay-api` — troca conjunta com backup, re-OAuth do seller
     sob a aplicação PJ e pagamento real + estorno/conciliação seguem
     pendentes. Split segue `false`/não validado; as evidências sandbox
     acima (mock/teste) ≠ Mercado Pago real, e `#168` não fecha por esta
     atualização.

---

## 7. Atualização 2026-12-19 — ticket Ed25519 e `quality_evaluation` (sem novo dinheiro real)

Sem repetir Pix teste, sem alterar produção/preço/split/credenciais/seller:

- **Prova PJ já registrada na issue:** OAuth seller `triovia-teste-168`, Pix
  real R$ 1,00 `paid` via webhook, ledger conciliado, estorno `refunded`,
  ledger zerado, split desligado. Isso supera o resíduo do §6.3 (trio
  aplicado e prova executada), mas não fecha seller/atrativo real, split
  comercial, NF, LGPD nem go-live em campo.
- **Ticket `JLPAY1:` Ed25519 (sintético):** código em
  `ops/pay-api/app/tickets.py` (emissão/parse/verify com expiração e
  assinatura por place) coberto por `tests/test_tickets.py` (roundtrip,
  namespace estrangeiro, chave errada/adulteração e — corrigido neste PR —
  expiração de fato rejeitada), `tests/test_tickets_api.py` (emissão
  idempotente, pubkey, verify) e `tests/test_orders_webhooks.py`
  (auto-emissão no `paid`, rejeição após `refunded`). Evidência in-process
  anterior: `verified=True` (§3).
- **`quality_evaluation` na aplicação PJ (somente leitura, 2026-12-19):**
  `application_list` via MCP oficial retornou 1 app — `Jalapao Monitor`
  (`5285079629607119`, Checkout Pro / integrated API `orders`,
  `Homologated (payments scope): yes`). Porém `quality_checklist` falhou
  com `OAuth ownership validation failed` (credencial atual do conector é
  API key, não OAuth do dono) e `list_test_orders` retornou
  `The application does not have a test seller configured yet.`
  Logo `quality_evaluation` **não** foi executado na PJ: pela descrição
  atual da ferramenta ele exige pagamento/order com credenciais TEST dos
  últimos 7 dias (`order_id` p/ Orders API, `payment_id` p/ Payments API),
  sem exigir credenciais de produção.
- **O que falta exatamente para fechar o escopo original:** (1) conectar o
  MCP Mercado Pago via OAuth da conta PJ dona do app `5285079629607119`;
  (2) configurar test seller/sandbox nessa aplicação e gerar order/payment
  TEST sintético (sem dinheiro real); (3) rodar `quality_evaluation` e
  atingir o mínimo, tratando os itens pendentes — no app Orders anterior
  eram `107` (`statement_descriptor`, peso 36; em Orders PIX o campo é
  rejeitado, depende de "Nome para extratos" na conta) e `998`
  (notificações/webhook `order`, peso 28), score 36/73 (§5);
  (4) fora do sandbox: seller/atrativo real, decisão de split, NF, LGPD e
  go-live em campo (gates de Rafael). Até lá `#168` permanece aberta.

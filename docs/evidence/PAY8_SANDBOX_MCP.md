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
| `mercadopago__quality_evaluation` | `application_id="7302012936068082"`, `order_id="ORDTST01MA282MN12SXJQ2R3YSXGS19G"`, `lang="pt"`, `site_id="MLB"` | **EXECUTADO (36 / min 73)** | Avaliação real concluída (`homologationApprove: false`); detalhamento na §4 |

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

---

## 4. Resultado do `mercadopago__quality_evaluation` (`36 / 73`) e pendências objetivas

Blocos **aprovados (`complete`)**:
- **Experiência de compra** (logos oficiais, mensagens de resposta, aprovado/recusado, cancelamento)
- **Segurança** (SSL / TLS)
- **Escalabilidade** (manual, logs)
- **Conciliação financeira** (`Relatório "Liberações"`, `Relatório "Dinheiro em conta"`, `Referência externa única`)
- Em **Aprovação dos pagamentos**: `741 Informações sensíveis na referência externa` (`complete`)
- Em **Transacional**: `61 E-mail do comprador` (`complete`, peso 36), `117`, `743`, `744` (`complete`)

Únicos **2 itens pendentes (`mandatory_strong`)** para atingir **100/100** (mínimo 73):

1. **`107` (`weight: 36`) — `Descrição - Fatura do cartão` (`statement_descriptor`):**
   - **Código corrigido em [PR #313](https://github.com/rafaloct/jalapao-monitor-v2/pull/313)** (`agent/pay-statement-descriptor`): `ops/pay-api/app/config.py` adiciona `PAYAPI_MP_STATEMENT_DESCRIPTOR` (padrão `"JALAPAO MON"`) e `ops/pay-api/app/mp.py` envia `statement_descriptor` (`.strip()[:22]`) em `POST /v1/payments` (contrato canônico D1), além de normalizar `data_id.lower()` no manifest do HMAC de webhooks (`ops/pay-api/app/routers/webhooks.py`).
   - **Achado ao vivo em Orders API Sandbox:** `POST /v1/orders` (PIX) rejeitou `statement_descriptor` com HTTP 400 `unsupported_properties` (tanto na raiz quanto em `transactions.payments[0]`). Logo, no app `7302012936068082` (`Orders API`), o item `107` depende de preencher **"Nome para extratos"** diretamente nas configurações da conta Mercado Pago (ou migrar a avaliação sandbox para credencial `TEST-` de **Payments API**).
2. **`998` (`weight: 28`) — `Notificações`:**
   - **Por que `save_webhook` NÃO foi executado automaticamente (`PRODUCTION_ALLOWED=NO`):** o app `7302012936068082` já possui webhooks de produção ativos e saudáveis (`5/5` HTTP 200 em `payment` + `mp-connect`). Como `mercadopago__save_webhook` tem `callback=""` por padrão e pode sobrescrever a URL/tópicos de produção ou rotacionar a assinatura secreta (`x-signature`), ele não foi chamado sem autorização explícita do mantenedor.

---

## 5. Próximos passos para fechar `#168` (`PAY-8`) em `100/100`

Decisão do mantenedor para fechar o item `998` (+28 pts → `64/73` ou `100/100` junto com *"Nome para extratos"*):

1. **Opção A (recomendada — alinhada à D1):** criar ou usar credenciais `TEST-` de **Payments API** (`/v1/payments`, que já aceita `statement_descriptor` do PR #313 + `application_fee` + tópico `payment` já ativo) e avaliar via `quality_evaluation(payment_id=...)`.
2. **Opção B (se mantiver avaliação via Orders API no app `7302012936068082`):**
   - Preencher **"Nome para extratos"** na conta Mercado Pago (item `107`, +36 pts → `72/73`); e
   - Autorizar explicitamente chamar `mercadopago__save_webhook` passando **simultaneamente** a URL de produção atual em `callback`, a URL de sandbox em `callback_sandbox` e `topics=["payment", "mp-connect", "order"]` (atualizando `PAYAPI_MP_WEBHOOK_SECRET` se houver rotação da assinatura secreta) para habilitar o item `998` (+28 pts → **`100/100`**, `homologationApprove: true`).

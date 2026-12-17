# Evidências PAY-8 — Sandbox Mercado Pago via MCP (`#168`)

- **Data:** 2026-12-17
- **Base:** `main` @ `a89bb28`
- **Issues vinculadas:** [#168](https://github.com/rafaloct/jalapao-monitor-v2/issues/168) (`PAY-8`), [#165](https://github.com/rafaloct/jalapao-monitor-v2/issues/165) (`PAY-5`), [#166](https://github.com/rafaloct/jalapao-monitor-v2/issues/166) (`PAY-6`)
- **Especificação:** [`PLANO-PAGAMENTOS-SPLIT.md`](../payments/PLANO-PAGAMENTOS-SPLIT.md) e [`CURADORIA-2026-12-08.md`](../decisions/CURADORIA-2026-12-08.md)

---

## 1. Resultados das chamadas ao MCP `mercadopago`

| Ferramenta MCP | Parâmetros | Resultado | Observação |
|---|---|---|---|
| `mercadopago__application_list` | — | **PASS** | AppID `7302012936068082` (`App-Checkout-Transparente-20261107-c63786dc72`), `Product: Checkout API (integrated API: orders)`, `Homologated (payments scope): yes`, `Eligible for test user automation: yes` |
| `mercadopago__create_test_user` (`seller`) | `site_id="MLB"` | **PASS** | Usuário de teste `seller` ativo (`User ID: 3911070485`, nickname `TESTUSER8097337454130235623`, criado em `2026-12-08T07:08:56-04:00`) |
| `mercadopago__create_test_user` (`buyer`) | `site_id="MLB"` | **PASS** | Usuário de teste `buyer` ativo (`User ID: 3911210231`, nickname `TESTUSER1918341266515097941`, criado em `2026-12-08T07:09:13-04:00`) |
| `mercadopago__search_documentation` | `term="application_fee pix split"`, `siteId="MLB"`, `language="pt"` | **PASS** | Documentação oficial MLB localizada (5 resultados) |
| `mercadopago__get_credentials` | `application_id="7302012936068082"` | **BLOCKED** | `OAuth ownership validation failed: The access token does not belong to an OAuth application. Only OAuth apps are allowed to use this tool.` |
| `mercadopago__quality_checklist` | `application_id="7302012936068082"` | **BLOCKED** | Mesmo erro de OAuth ownership do conector MCP |
| `mercadopago__notifications_history` | `application_id="7302012936068082"` | **BLOCKED** | Mesmo erro de OAuth ownership do conector MCP |
| `mercadopago__quality_evaluation` / `save_webhook` | — | **NOT_RUN / BLOCKED** | Dependem de credenciais OAuth do app `7302012936068082` e de `payment_id` real em sandbox |

*(Nenhuma senha, token ou secret foi logado ou versionado.)*

---

## 2. Estado dos serviços e suítes locais (`PAY-5`, `PAY-6`, `PAY-8`)

| Verificação | Resultado | Evidência |
|---|---|---|
| Serviço público `jalapao-pay` (`https://jalapao-pay.ipexdesenvolvimento.cloud/health`) | **PASS** | HTTP 200 `{"status":"ok","db":"up"}` |
| Inventário Dokploy (`dokploy__project-all`, somente leitura) | **PASS** | `jalapao-pay` (production) e `jalapao-pay-staging` (staging) com status `done` |
| `ops/pay-api` (`pytest -q`) | **PASS** | `30 passed in 0.71s` (OAuth, orders `cardapio`/`diaria`/`ticket`, webhook HMAC, `application_fee`, tickets Ed25519 `JLPAY1:`, ledger) |
| App Flutter — testes de pagamentos, catálogo e fechamento (`test/services/payments`, `test/services/enterprise`, `test/services/catalog`, `charges_today_screen_test`, `entrance_charge_sheet_test`, `sales_actions_test`) | **PASS** | `86 passed` |

---

## 3. Cobertura já implementada vs bloqueio para fechar `PAY-8` (`#168`)

- **Já pronto no código (`main`):**
  - `ops/pay-api`: OAuth `mp-connect`, `POST /orders` com `module` (`cardapio`, `diaria`, `ticket`, `generico`), PIX `/v1/payments` + `application_fee`, fallback degradado sem split, webhook HMAC `/webhooks/mp`, emissão/verificação Ed25519 `JLPAY1:` e `/orders/ledger`.
  - App Flutter: `MenuComandaScreen` (PAY-5), cobrança e conciliação na `PlaceReservationScreen` + `DailyCloseService` (PAY-6), `EntranceChargeSheet` + `ChargesTodayScreen` + `TicketCheckService` (PAY-8/PAY-4).
- **O que bloqueia o teste E2E vivo em sandbox e o `quality_evaluation`:**
  1. O conector MCP do Mercado Pago está autenticado sem posse OAuth sobre o app `7302012936068082` (`OAuth ownership validation failed`).
  2. **Ação humana necessária para destravar #168:** reconectar o conector MCP `mercadopago` via OAuth da conta dona do app `7302012936068082` (ou configurar no ambiente de staging `jalapao-pay-staging` o `Client ID`, `Client Secret` e `Webhook Secret` de teste gerados no Mercado Pago Dev Dashboard apontando o webhook sandbox para `/webhooks/mp`), executar um pagamento PIX teste usando o seller `3911070485` e então rodar `mercadopago__quality_evaluation` com o `payment_id` gerado.

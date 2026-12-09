# Curadoria de Decisões — 2026-12-08

> Agente curador (`CUR-1` / `ops/agent/curador.sh`, cron WSL `17 */4 * * *`).
> Material revisado: `docs/decisions/PAGAMENTOS-ARQ-001.md` (D1–D6) contra `docs/payments/PLANO-PAGAMENTOS-SPLIT.md`, `docs/research/NORMAS-VERIFICADAS-JALAPAO.md` e implementação verificada em `ops/pay-api/` (`513eebf`).

## Resumo de vereditos

| ID | Decisão | Veredito | Pontos críticos / ressalvas |
|---|---|---|---|
| **D1** | Mercado Pago Payments API `/v1/payments` + `application_fee`, PIX-first | **APROVADO_COM_RESSALVA** | Corrigir resíduo textual em `PLANO-PAGAMENTOS-SPLIT.md` §2/§10 que ainda citava Checkout Pro/`marketplace_fee`; validar em sandbox real após `PAY-8` (credenciais `#manual`). |
| **D2** | `pay-api` dedicado no Dokploy (`jalapao-pay`), separado do `jalapao-ingest-api` | **APROVADO** | Isolamento de segredos (Fernet/OAuth/Ed25519) e caminho do dinheiro já live e verificado (`https://jalapao-pay.ipexdesenvolvimento.cloud/health` → 200 `db=up`). |
| **D3** | Taxa de gestão 1% apenas sobre `mp_link` (`paid`); `external` sem cobrança | **APROVADO** | Preserva não-exclusividade real e simplicidade de campo; validado em `orders.py` (`fee=0` em external e ledger exclui `refunded`). |
| **D4** | Ticket comercial `JLPAY1:` Ed25519 por place, verificação offline | **APROVADO_COM_RESSALVA** | Amparado pela distinção expressa entre ingressos privados e TTS (LC 003/2026 art. 152, §6º) e livre trânsito (Dec. 099/2026 art. 11, §2º). **Ressalva obrigatória no app (PAY-4 Flutter)**: garantir exibição inequívoca do selo `"COMPROVANTE COMERCIAL — não é voucher oficial nem comprovante TTS"` e não exigir CADASTUR para associações quilombolas/condutores locais (IN SECTUR-TO 002/2022 art. 2º, parágrafo único). |
| **D5** | `payments_mode` por place com default `off` (opt-in explícito) | **APROVADO** | Coerente com não-exclusividade e `DELETE /oauth/disconnect/{place_id}` (opt-out sem perda de chaves de ticket ou histórico). |
| **D6** | Gate produção split real condicionado à abertura do CNPJ TrioVia (`PAY-CNPJ`) | **BLOQUEAR** | Depende de ação externa do mantenedor (emissão do CNPJ + conta MP formal + credenciais no Dev Dashboard). Até liberação, operação em produção limitada a `external` (fee 0%) e sandbox MP. |

---

## Análise detalhada por decisão

### D1 — Contrato MP: Payments API `/v1/payments` + `application_fee`, PIX-first
- **Veredito**: `APROVADO_COM_RESSALVA`
- **Evidência**:
  - Doc oficial de migração do Mercado Pago confirma que a Orders API ainda não substitui o mecanismo de retenção de comissão (split).
  - `/v1/payments` com `payment_method_id: "pix"` + `application_fee` usando o `access_token` do seller (via OAuth mp-connect) entrega QR PIX nativo na tela do tablet — o turista paga de qualquer banco sem precisar de conta MP, aderente à realidade rural do Tocantins.
  - Implementado e testado em `ops/pay-api/app/mp.py` e `tests/test_orders_webhooks.py` (taxa exata de 1% = `round(amount_cents * 0.01)`).
- **Ressalva**:
  - `docs/payments/PLANO-PAGAMENTOS-SPLIT.md` ainda mantém menções legadas a "Checkout Pro / preference / `marketplace_fee`" nos §§2, 4, 5 e 10, gerando ambiguidade para o loop autônomo (`PAY-5`..`PAY-8`). Alinhar o texto com §1.5.
  - Em campo com conectividade intermitente, o fluxo `mp_link` depende de rede no momento de gerar o QR; o app DEVE oferecer fallback instantâneo de 1 toque para `external` quando offline.

### D2 — `pay-api` dedicado no Dokploy (`jalapao-pay`)
- **Veredito**: `APROVADO`
- **Evidência**:
  - Separa credenciais financeiras (tokens OAuth seller, webhook secret, chaves privadas Ed25519 Fernet-encrypted) do PocketBase operacional e do `jalapao-ingest-api` (GCP-3B, PR #159).
  - Zero custo adicional de nuvem (usa VPS Dokploy existente com 18GB RAM livre e Traefik TLS automático).
  - Já em produção com HTTPS válido (`15dc60c` / `513eebf`), 11/11 testes verdes e E2E smoke live aprovado.

### D3 — Taxa de gestão 1% somente em `mp_link` (`paid`); `external` isento
- **Veredito**: `APROVADO`
- **Evidência**:
  - Garante não-exclusividade econômica real: o contratante que opera em dinheiro ou PIX próprio não sofre cobrança nem lock-in.
  - `GET /orders/ledger` contabiliza `fee_cents_total` exclusivamente sobre `status == "paid"` (`mp_link`), zerando automaticamente em `refunded` e mantendo `external_confirmed` com `fee = 0`.
  - Evita contencioso operacional de cobrança pós-faturada sobre dinheiro em espécie em território remoto.

### D4 — Ticket comercial `JLPAY1:` Ed25519 por place, verificação offline
- **Veredito**: `APROVADO_COM_RESSALVA`
- **Evidência normativa (`NORMAS-VERIFICADAS-JALAPAO.md`)**:
  - **LC 003/2026 (Mateiros), art. 152, §6º**: distingue expressamente os ingressos cobrados por atrativos privados da Taxa de Turismo Sustentável (TTS).
  - **Decreto 099/2026, art. 8º e art. 11, §2º**: veda retenção de TTS por hotéis/terceiros e proíbe barrar livre trânsito em vias públicas por inadimplemento tributário. O `JLPAY1:` é exclusivamente recibo/ingresso comercial privado — nunca coleta TTS e nunca bloqueia acesso.
  - **LGPD (art. 6º, III) e Decreto 099/2026 (art. 16)**: payload `JLPAY1:<place>:<tid>:<exp>:<prod>` não contém CPF, nome ou qualquer PII do turista.
  - **Não-exclusividade verificada em código**: `ops/pay-api/app/routers/tickets.py` auto-provisiona o par Ed25519 (`status="keys_only"`) sem exigir OAuth MP; `POST /tickets/verify` rejeita silenciosamente (`not_jlpay1`) qualquer QR externo (`VOUCHER:`, `TTS:`, URLs estaduais).
- **Ressalvas obrigatórias para implementação no App (PAY-4 Flutter)**:
  1. Exibir o selo `COMPROVANTE COMERCIAL — não é voucher oficial nem comprovante TTS` em tela e na impressão ESC/POS.
  2. Nunca exigir CADASTUR como pré-requisito de habilitação comercial para Associações Quilombolas (Mumbuca, Rio Novo, Carrapato, Boa Esperança, Prata) e condutores locais (IN SECTUR-TO 002/2022, art. 2º, parágrafo único).
  3. Reconciliar `used_at` via outbox offline (Drift/WAL) tratando conflito de dois tablets lendo o mesmo QR offline como aviso operacional auditável, nunca bloqueio destrutivo.

### D5 — `payments_mode` por place com default `off` (opt-in explícito)
- **Veredito**: `APROVADO`
- **Evidência**:
  - Nenhum atrativo/restaurante/pousada tem cobrança ligada por padrão.
  - `DELETE /oauth/disconnect/{place_id}` implementado e testado: limpa tokens MP e mantém chaves Ed25519 + histórico intactos.

### D6 — Gate produção split real condicionado ao CNPJ TrioVia (`PAY-CNPJ`)
- **Veredito**: `BLOQUEAR` (gate humano mantido)
- **Evidência**:
  - Conta marketplace/split em produção exige titularidade PJ formalizada + credenciais `PAYAPI_MP_CLIENT_ID`, `PAYAPI_MP_CLIENT_SECRET` e `PAYAPI_MP_WEBHOOK_SECRET` configuradas no Mercado Pago Dev Dashboard (conector MCP não possui OAuth owner para operações de escrita).
- **Perguntas exatas para o mantenedor quando desbloquear `PAY-8` / `PAY-CNPJ`**:
  1. Para **sandbox (PAY-8 agora)**: pode gerar `Client ID`, `Client Secret` e `Webhook Secret` do app `App-Checkout-Transparente-20261107-c63786dc72` (appid `7302012936068082`) no Mercado Pago Dev Dashboard apontando o webhook para `https://jalapao-pay.ipexdesenvolvimento.cloud/webhooks/mp`?
  2. Para **produção (`PAY-CNPJ`)**: assim que o CNPJ TrioVia sair, confirmar a conta MP titular receptora da taxa de gestão de 1% para liberar `mp_link` em produção.

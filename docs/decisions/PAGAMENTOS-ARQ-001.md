# PAGAMENTOS-ARQ-001 — Decisões arquiteturais do módulo de pagamentos

STATUS: APROVADO_COM_RESSALVA (D1-D5 aprovadas; D6 bloqueada aguardando CNPJ/Dev Dashboard)
Curado em 2026-12-08 — ver docs/decisions/CURADORIA-2026-12-08.md
Origem: docs/payments/PLANO-PAGAMENTOS-SPLIT.md §10 (mantenedor pediu split MP 1% + módulos cardápio/diária/ticket, não-exclusivo, sem conflito de ticket, 2026-12-08)
Curadoria: itens D1–D5 abaixo (`#curador`)

- **D1** — Contrato MP: **Payments API `/v1/payments` + `application_fee`, PIX-first** (QR PIX na tela do tablet; turista paga de qualquer banco). Orders API do app existente NÃO suporta split (doc oficial); Checkout Pro = fallback p/ cartão sem tokenização (exige app novo no Dev Dashboard — MCP create_application recusado sem OAuth owner).
- **D2** — `pay-api` dedicado (Dokploy compose `jalapao-pay`), separado do `jalapao-ingest-api` Cloud Run (GCP-3B).
- **D3** — Taxa 1% só sobre caminho `mp_link`; caminho `external` sem cobrança em v1.
- **D4** — Ticket `JLPAY1:` Ed25519 por place, verificação offline no device via `places.ticket_pubkey`.
- **D5** — `payments_mode` por place com default `off` (opt-in explícito do contratante).
- **D6** — Gate produção split real: exige CNPJ TrioVia (em abertura) → `#manual PAY-CNPJ`.

# CLPI-WORM-01 — Decisão de retenção do cofre comunitário

**Status:** `DECIDIDO-PROVISÓRIO` (DRAFT operacional) — adotado pelo mantenedor em 2026-12-07. Revisão jurídica obrigatória antes do gate G7 / primeiro upload de ata real.

**Controlador:** `[RAZÃO SOCIAL — CNPJ <CNPJ>]` — CNPJ em abertura; até emissão, o mantenedor (pessoa física) responde como controlador de fato, mesma convenção de `OPTIN-COMUNICACAO-LGPD.md`.

## Decisão

O bucket `jalapao-clpi-worm` usa **retenção de 10 anos NÃO-travada** (`retention_policy.is_locked=false`) + versioning + CMEK dedicado + UBLA/PAP enforced + IAM restrito + lifecycle → Archive em 90 dias.

**Bucket Lock fica descartado por ora**, não por fraqueza técnica mas por irrevogabilidade prematura: `is_locked=true` é o equivalente GCP do S3 Object Lock `COMPLIANCE` — uma vez ativado, **nem o admin do projeto** consegue apagar objeto ou reduzir a retenção antes do prazo. Diante de upload acidental de PII ou pedido de eliminação LGPD (art. 18 VI), a única saída seria destruir o projeto — conflito direto com a solução natural adotada para a fase pré-jurídica.

## Por que é a solução natural agora

| Fator | Consequência |
|---|---|
| CNPJ em abertura, sem assessoria jurídica contratada | Decisão irreversível de 10 anos não deve preceder a entidade que a responde |
| Bucket ainda vazio (gate G7 pendente) | Nada está sob risco hoje — o custo de esperar é zero |
| `is_locked=false` → `true` é upgradeável depois | A decisão é **reversível em uma direção**: travar depois é trivial, destravar nunca |
| LGPD/DSR sem exceção processada ainda | Antes de qualquer incidente real de eliminação, o jurídico deve opinar |

## Configuração adotada (foundation/main.tf)

- `retention_period = clpi_retention_days * 86400` (default 10 anos) — objeto novo não pode ser deletado/substituído antes do prazo, **mas a policy em si pode ser removida por admin** (diferença-chave vs. lock)
- `versioning.enabled` + `public_access_prevention=enforced` + UBLA
- CMEK: keyring `jalapao-clpi` + chave dedicada `jalapao_clpi_vault` (KMS IAM no service agent do GCS apenas)
- `lifecycle_rule` → **Archive após 90d** (paridade com a regra Glacier do spec AWS: áudio é caro em Standard)
- IAM: sem bindings de escrita amplos — apenas o pipeline de atas autorizado escreve (configurar no módulo que criar o job de ingestão de atas)

## Gatilhos para revisão (gate G7)

Antes do primeiro upload de ata real, reabrir esta decisão com assessoria jurídica e coordenação comunitária:

1. Travar `is_locked` para um **segundo bucket exclusivo** de atas coletivas **sem PII individual** (modelo híbrido: WORM-lock só para o que nunca precisará de DSR)
2. Definir procedimento DSR: quem executa `storage.objects.delete` sob `retention_policy` removida temporariamente, com ata registrando a exceção
3. Confirmar cripto-shredding como alternativa para PII (destruir a DEK do envelope em vez do objeto)

## O que NÃO foi decidido

- Processo de ingestão de atas (pipeline em si) — módulo futuro
- Migração dos objetos AWS existentes, se houver — fora do escopo desta decisão

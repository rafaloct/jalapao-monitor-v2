# ACT-1 — Ativação por chave (trial/demo sem MDM manual)

Pedido de Rafael (2026-12-19): método de ativação por chave para o
atrativo baixar o app na Play Store (versão de teste), ativar com uma
chave gerenciável — mais fácil que instalar MDM manualmente no local —
e facilitar demo days vendo recursos reais em contas em período de
teste.

## Desenho

```
TrioVia gera chave ──► entrega ao atrativo (presencial/WhatsApp/papel)
                              │
atrativo instala app (Play) ──┤ login com a conta dele
                              ▼
app digita JM-XXXX-XXXX-XXXX-XXXX ──► POST /api/ativacao (Hub)
                              │        hash lookup + regras + auditoria
                              ▼
              vínculo conta+aparelho+place, trial até dd/mm
```

- **Formato:** `JM-XXXX-XXXX-XXXX-XXXX` — 15 símbolos Crockford base32
  (75 bits) + checksum. Sem I/L/O/U: dá para ditar no demo day sem
  confusão; a normalização ainda aceita O→0 e I/L→1.
- **Servidor guarda só hash:** `activation_keys.key_hash` (sha256 ou
  HMAC com `ACTIVATION_KEY_PEPPER` do ambiente do Hub — pepper nunca
  vai ao repo/cliente) + `key_prefix` (4 símbolos) para suporte.
  A chave em claro existe só na geração e na mão do atrativo.
- **Vínculo:** `activation_redemptions` liga conta + rótulo do aparelho
  + `place_id`, com `trial_expires_at` = menor entre o teto da chave e
  resgate + `trial_days`. Mesmo aparelho resgatando de novo é
  idempotente (reinstalar não consome vaga nem reinicia o trial).
- **Limites:** `max_devices` por chave, teto absoluto `expires_at`,
  rate-limit de 10 tentativas/min/IP no endpoint, erro genérico
  (`activation_denied`) anti-enumeração.
- **Revogação/expiração:** `status=revoked` (+`revoked_at`) na chave ou
  no resgate; avaliada no servidor a cada resgate. Conta já vinculada a
  outro place nunca é capturada pela chave (`place_mismatch` interno).
- **Auditoria:** `activation_events` append-only (created/redeemed/
  denied/revoked) com prefixo + motivo interno, sem chave/hash completo.
- **Regras PocketBase fail-closed** (migration `1799100000`): gestão
  (`admin`/`coordenador`) cria/revoga; conta de serviço do Hub só lê
  chaves e escreve resgate/auditoria; operador/anônimo não lista nada;
  a própria conta lê o seu resgate ("teste até dd/mm"). Delete: ninguém.

## Como usar no demo day

1. **Antes:** gerar uma chave por atrativo/demo (place sintético ou o
   place real já cadastrado), plano `demo`, `trial_days` curto
   (ex.: 14), `max_devices` 3, teto `expires_at` logo após o evento:

   ```bash
   python3 tooling/activation_keys/activation_keys.py generate \
     --place-id <place> --label "Demo day — <atrativo>" \
     --plan demo --trial-days 14 --max-devices 3 \
     --expires-at 2027-01-31T00:00:00Z
   ```

   O CLI imprime a chave uma vez e o JSON do registro (só hash) para
   inserir em `activation_keys` como admin/coordenador. **Nunca**
   colar chave real em chat, issue, repo ou log.
2. **No demo:** atrativo instala pela faixa de teste da Play, entra com
   a conta dele, digita a chave; o app chama `POST /api/ativacao` e
   recebe `placeId`, `plan` e `trialExpiresAt` — recursos reais na
   conta de teste, sem MDM e sem tocar no tablet de campo.
3. **Depois:** revogar a chave (status) ou deixar expirar; conferir
   `activation_events` por prefixo para saber quem ativou/foi negado.
   Converter para piloto pago é ato comercial separado (preço/split
   seguem gate de Rafael) — a chave não cobra nada.

## Estado desta fatia e gates

Entregue: schema (migration `1799100000`), lib pura com testes,
endpoint de resgate com rate-limit/auditoria, CLI de geração com
testes no CI e tela Flutter "ativar com chave" (onboarding e Conta
do posto) exibindo "teste até dd/mm". Migration aplicada em
**staging** em 2026-12-19 com backup prévio do volume e health 200;
resgate sintético ponta a ponta provado e limpo no mesmo dia
(evidência no relatório de campo da ativação).

Falta (gates, nesta ordem):

1. Build interno/OTA staging para provar a tela em A/B.
2. Painel de gestão de chaves (criar/revogar/listar por prefixo) —
   até lá, CLI + PocketBase admin.
3. Produção: migration + `ACTIVATION_KEY_PEPPER` no Hub + faixa Play
   são gate expresso de Rafael. Preço/mensalidade não entram aqui.

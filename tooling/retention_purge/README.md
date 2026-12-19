# Purga/anonimização de retenção LGPD (#13)

Ferramenta stdlib (`retention_purge.py`) que executa os prazos de
retenção aprovados em 2026-12-19 (`docs/security/ATA_DECISOES_LGPD_2026-12-19.md`,
LGPD-4; `docs/security/RETENTION_POLICY.md` §3/§5). **Dry-run por
padrão** — nada muda sem `--apply` explícito.

## O que executa

| Regra | Recorte | Prazo aprovado | Destinação |
|---|---|---|---|
| R3 | `reservations` `concluida`/`cancelada` | check-out/cancelamento + 90 dias | limpa `guest_name`, `contact_phone`, `notes` (linha operacional permanece) |
| R5 | `visits`/`place_visits` | fim do dia civil `America/Sao_Paulo` | limpa `group_name` (+ `place_visits.notes`) |
| R4 | `places` `archived` | arquivado + 12 meses | `owner_name` → `[minimizado]` (campo obrigatório), `contact_phone` → vazio |
| R6 | `users` (equipe) | vínculo + 30 dias | **só sinaliza** `manual_review`; conta nunca é alterada pela ferramenta |
| R10 | arquivos em `--backups-dir` | rotação de 30 dias | expira arquivo regular de backup (`.zip/.tar/.gz/.db/...`) além do prazo |
| CONSENT | `offer_subscribers` | 180 dias sem interação; revogação (`opt_out_at`) + 24h | limpa `contact`/`interests`, `status=expired`/`revoked`, grava `anonymized_at` (tombstone) |
| R11 | `data_subject_requests` | 5 anos (`retention_until` ou `received_at` + 5 anos) | limpa resumos/`handler_user_id`; tipo/datas/status (o fato) permanecem |

Garantias: anonimização por sobrescrita (nunca DELETE de registro);
sem âncora temporal legível o registro é `indeterminate` e fica
intacto; idempotente (re-rodar após apply = zero ações); relatório
JSON sem valores PII (só coleção/id/regra/campos/datas); ledger de
tombstones JSONL sem PII, reaplicável pós-restore com
`--reapply-tombstones` (política §5.3 — restaurar backup não
ressuscita PII eliminada).

Âncoras conservadoras onde o schema não tem campo próprio:
cancelamento de reserva e arquivamento de `places` usam `updated`
como proxy (edição posterior só adia a purga, nunca antecipa).

## Uso

Dry-run sobre export JSON `{collection: [registros]}`:

```bash
python3 tooling/retention_purge/retention_purge.py --input export.json
```

Apply sobre cópia JSON + ledger (a entrada nunca é sobrescrita):

```bash
python3 tooling/retention_purge/retention_purge.py --input export.json \
  --apply --output export-anonimizado.json --tombstones ledger.jsonl
```

Dry-run contra PocketBase (token de superuser só via ambiente):

```bash
PB_SUPERUSER_TOKEN=... python3 tooling/retention_purge/retention_purge.py \
  --pb-url https://<staging> --pb-token-env PB_SUPERUSER_TOKEN
```

Apply em PocketBase/backups exige **duas** flags explícitas:
`--apply --confirm-apply`. Backups: `--backups-dir <dir>`.

Reaplicação pós-restore:

```bash
python3 tooling/retention_purge/retention_purge.py --input restaurado.json \
  --reapply-tombstones ledger.jsonl --apply --output restaurado-limpo.json
```

## Testes

Registros 100% sintéticos, sem rede:

```bash
python3 -m unittest discover -s tooling/retention_purge -v
```

No CI, a suite roda pelo job `ci/api` existente via ponte
`api/tests/test_retention_purge_ci.py` (sem tocar `.github/workflows`).

## Limites e gates (não implementado aqui)

- **Sem agendamento:** a ferramenta é manual/dry-run-first. Ligar cron
  em staging/produção, e qualquer apply sobre dado real, é gate de
  Rafael (produção/dados reais/LGPD). Apply em staging só sobre
  sintético identificado.
- **Schema criado, não aplicado:** a migration
  `1798900000_lgpd9_retention_schema` cria `users.link_ended_at`
  (âncora canônica da R6, não auto-atribuível pela API),
  `offer_subscribers` e `data_subject_requests` com regras
  fail-closed (só `admin`/`coordenador`; delete pela API: ninguém).
  Aplicar em staging/produção e o fluxo de offboarding/captura de
  consentimento seguem gate humano — esta ferramenta só purga onde
  o schema já existir.
- **Operacional granular** (ciclo do Plano de Manejo + 12 meses →
  agrega/anonimiza) segue sem recorte próprio; exige agregação.
- **Backups fora de diretório local** (Dokploy/GCP/objeto) não são
  alcançados: a rotação R10 aqui cobre só o diretório explicitamente
  passado; a rotação dos backups gerenciados segue no runbook da infra.
- Mídia/snapshot segue indefinida/bloqueada (LGPD-5), fora daqui.

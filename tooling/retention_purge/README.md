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
- **R6 incompleta por schema:** `users` não tem campo de fim de
  vínculo; a sinalização só dispara se o registro trouxer
  `vinculo_encerrado_em`/`link_ended_at`/`disabled_at`. Criar o campo
  (migration) e o fluxo de offboarding é decisão/recorte próprio.
- **Sem collection, sem purga:** consentimento de ofertas (180 dias,
  revogação 24h), registro de pedido de titular (5 anos) e
  operacional granular (ciclo do Plano de Manejo + 12 meses →
  agrega/anonimiza) não têm onde morar no schema atual; entram quando
  as collections existirem.
- **Backups fora de diretório local** (Dokploy/GCP/objeto) não são
  alcançados: a rotação R10 aqui cobre só o diretório explicitamente
  passado; a rotação dos backups gerenciados segue no runbook da infra.
- Mídia/snapshot segue indefinida/bloqueada (LGPD-5), fora daqui.

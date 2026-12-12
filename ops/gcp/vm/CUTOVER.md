# Corte de produção para a VM GCP — 2026-12-11

Autorizado pelo mantenedor em 2026-12-11. Janela: ~20:16–20:20 UTC.

## O que foi feito

| Passo | Detalhe |
|---|---|
| Congelamento | `jalapao-pb-prod` e `jalapao-pay-arsjif-pay-api-1` parados no host Dokploy (não removidos) |
| PocketBase | `data.db` copiado (sem `auxiliary.db` de logs nem `backups/`); 0.39.4 → 0.40.6 na subida; migrations do repo aplicadas (idempotentes) |
| pay-api | `pg_dump --clean --if-exists --no-owner --no-acl` restaurado no `payapi-db` da VM |
| Segredos | `PAYAPI_FERNET_KEY` e `PAYAPI_MP_*` de produção levados para o `.env` da VM (600) sem passar por log |
| Hosts | Caddy atende oficiais (`PB_HOST`, `PAY_HOST`) + provisórios `-gcp` (`*_ALIASES`) |
| DNS | `pb-jalapao` e `jalapao-pay` → IP externo estático da VM `jalapao-prod` (`gcloud compute instances describe`), `proxied=false`, TTL 60 |
| Pós | superuser de automação `ops-vm@…` (senha só em `.superuser`, 600); 22 fotos principais em `places.image` |

App, Hub e webhook do Mercado Pago não mudaram: usam os mesmos nomes.

## Verificação

- `https://pb-jalapao.ipexdesenvolvimento.cloud/api/health` e `https://jalapao-pay.ipexdesenvolvimento.cloud/health` → 200 (TLS da VM).
- Contagens após o corte: places 110, visits 129, place_visits 200.
- Miniatura `?thumb=480x480` servida; login de gestor ok.

## Rollback (se necessário)

1. Cloudflare: voltar os dois registros A para o IP do host ipex (Dokploy) (pb-jalapao com `proxied=true`).
2. No host Dokploy: `docker start jalapao-pb-prod jalapao-pay-arsjif-pay-api-1`.
3. O que foi gravado na VM depois do corte NÃO volta sozinho: exportar da VM antes do passo 1.

Cópia do `pb_data` original da VM (pré-corte) em `/root/pb_data_vm_antes`; dumps do corte em `/root/cutover/`.

## Pendências

- Remover os containers antigos do Dokploy após o campo (≥ 14 dias estáveis).
- Hub continua no Dokploy (lê `pb-jalapao` por nome).

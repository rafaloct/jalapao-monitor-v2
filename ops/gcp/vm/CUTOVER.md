# Corte de produção para a VM GCP — 2026-12-11

> **HISTÓRICO — não usar para operar.** Em 2026-12-25 a produção saiu desta VM
> e voltou para o Dokploy. O rollback e a atualização descritos aqui
> apontariam para dados velhos. Ver
> [DOKPLOY_RUNBOOK.md §2.5](../../../docs/operations/DOKPLOY_RUNBOOK.md).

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

## Atualizar a VM a partir da `main`

Desde 14/12/2026 `/opt/jalapao` deve ser um clone git do repositório público
(antes era uma cópia de arquivos, o que exigia colar arquivos à mão). Os
segredos ficam em `ops/gcp/vm/.env`, ignorado pelo git.

```bash
# backup consistente do banco antes de qualquer atualização
sudo mkdir -p /root/backups && sudo python3 -c "import sqlite3,datetime;s=sqlite3.connect('file:/var/lib/docker/volumes/vm_pb_data/_data/data.db?mode=ro',uri=True);d=sqlite3.connect('/root/backups/data-%s.db'%datetime.datetime.utcnow().strftime('%Y%m%dT%H%M%SZ'));s.backup(d);d.close();print('backup ok')"
cd /opt/jalapao && sudo git pull --ff-only
cd ops/gcp/vm && sudo docker compose up -d --build pocketbase
```

Migrations novas sobem na reconstrução; as já aplicadas não rodam de novo.

## Contas de gestão e de posto

`ops/pocketbase/criar-contas.py` cria (ou troca a senha de) contas `gestor`,
`coordenador`, de posto (`posto-NN@jalapao-monitor.invalid`, papel
`operador`) e a conta de serviço do Hub (`--servico`).

Recomendado: rodar no Cloud Shell com `--gcp-project`, que guarda cada senha
no **Google Secret Manager** e não mostra nenhuma na tela.
`--trocar-superuser` também troca a senha do superuser na VM (pelo túnel
IAP; a senha vai pela entrada padrão) e guarda em `jalapao-pb-superuser` —
depois disso o script não pergunta mais nada.

```bash
python3 ops/pocketbase/criar-contas.py \
  --pb https://pb-jalapao.ipexdesenvolvimento.cloud --gcp-project jalapao-monitor-v2 \
  --trocar-superuser <email-superuser> --gestor <seu-email> --postos 4 --servico
```

Consultar uma senha depois:

```bash
gcloud secrets versions access latest --secret=jalapao-conta-posto-01 --project=jalapao-monitor-v2
```

(ou console do Google Cloud → Segurança → Secret Manager). Cada troca vira
uma versão nova do secret; as antigas ficam no histórico.

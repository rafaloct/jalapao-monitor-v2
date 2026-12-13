# Runner de CI na VM `jalapao-ci` (GCP)

Criado em 2026-12-12 porque o GitHub Actions hospedado ficou bloqueado por
falha de pagamento da conta. Os cinco jobs leves do `ci.yml`
(`ci/flutter-unit`, `ci/flutter-analyze`, `ci/dart-format`,
`ci/docs-integrity`, `ci/secrets-scan`) passam a rodar num runner
self-hosted; os nomes dos checks não mudam.

## Liga e desliga

- `runs-on: ${{ vars.CI_RUNS_ON || 'ubuntu-latest' }}` nos jobs leves.
- Variável de repositório `CI_RUNS_ON=jalapao-ci` → runner da VM.
- Apagar a variável → volta ao `ubuntu-latest` (quando a cobrança voltar).
- `ci/e2e-testlab` continua em `ubuntu-latest`: precisa de Java, Android SDK,
  limpeza de disco com sudo e WIF.

## A VM

| Item | Valor |
| --- | --- |
| Projeto / zona | `jalapao-monitor-v2` / `southamerica-east1-a` |
| Nome | `jalapao-ci` (separada da `jalapao-prod`) |
| Máquina | e2-standard-2 **spot**, disco 50 GB pd-balanced, Ubuntu 24.04 |
| Service account | `sa-ci-runner`, **sem papéis**; escopo só `logging.write` |
| Preparação | `ops/gcp/ci-runner/startup.sh` (metadata `startup-script`, idempotente) |
| Runner | usuário `runner`, `/home/runner/actions-runner`, serviço systemd, label `jalapao-ci` |

Spot pode ser preemptada (termination action = STOP): o runner fica offline e
os jobs esperam na fila até 24 h. Religar: `gcloud compute instances start
jalapao-ci --zone=southamerica-east1-a`.

## Segurança

- Repositório **privado**; mesmo assim, o runner só deve servir este repo.
- Nenhum segredo de produção na VM. A SA não tem papel em projeto.
- O runner roda código de qualquer branch que abra PR: não dar acesso de
  escrita ao repositório a quem não for confiável.

## Registrar de novo

```bash
TOKEN=$(gh api -X POST repos/rafaloct/jalapao-monitor-v2/actions/runners/registration-token -q .token)
# na VM, como usuário runner:
./config.sh --url https://github.com/rafaloct/jalapao-monitor-v2 --token "$TOKEN" \
  --name jalapao-ci --labels jalapao-ci --unattended --replace
sudo ./svc.sh install runner && sudo ./svc.sh start
```

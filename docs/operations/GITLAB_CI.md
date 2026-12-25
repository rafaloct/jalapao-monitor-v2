# CI no GitLab

> Estado em 2026-12-25: arquivo pronto e ensaiado, **ainda não ativo**. O
> projeto não existe no GitLab; quem vale até lá é `.github/workflows/ci.yml`.

`.gitlab-ci.yml` roda em todo MR do próprio projeto, em push na `main` e por
disparo manual, no runner próprio com a tag `tailnet`.

| Job GitLab | Equivale a (GitHub) | Imagem |
|---|---|---|
| `docs-integrity` | `ci/docs-integrity` | `python:3.12` |
| `secrets-scan` | `ci/secrets-scan` | gitleaks v8.28.0 |
| `api` | `ci/api` | `python:3.12-slim` |
| `pay-api` | sem equivalente: esta suíte não rodava em CI | `python:3.12-slim` |
| `hub` | `ci/hub` | Playwright v1.66.0 |
| `flutter` | `ci/flutter-unit`, `ci/flutter-analyze`, `ci/dart-format` | `debian:12-slim` + SDK oficial 3.47.7 |

`release-apk`, `twa-release` e `e2e-testlab-release` **continuam no GitHub**: a
assinatura usa federação de identidade do Google restrita àquele repositório,
e a página `/baixar` aponta para os Releases de lá.

## Ativação (mantenedor)

1. **Importar** `rafaloct/jalapao-monitor-v2` do GitHub como projeto
   **privado** no grupo da TrioVia.
2. **Settings → CI/CD → Runners:** desligar os compartilhados e habilitar o
   runner com a tag `tailnet` no projeto. **Não** habilitar runner que monte
   cofre: nenhum job daqui precisa de segredo.
3. **Settings → Merge requests:** marcar *Pipelines must succeed* e deixar
   desmarcado *Skipped pipelines are considered successful*.
4. **Repository → Protected branches:** `main` sem push direto.
5. Rodar **Build → Pipelines → Run pipeline** na `main` e guardar o link como
   evidência na #14.
6. Escolher **um** lugar para o merge. Se for o GitLab, configurar espelho de
   push para o GitHub: o deploy do Dokploy e os releases dependem da `main` de
   lá. Mesclar nos dois lados faz as `main` divergirem e o espelho parar.
7. Só depois de alguns MRs verdes, aposentar `ci.yml` em PR próprio.

## Cuidados

- O runner divide a VPS com o Dokploy. `hub` e `flutter` são pesados (o SDK
  baixa 1,5 GB por execução); limitar a concorrência do runner a 1 ou 2.
- MR de fork não roda: executaria código de terceiros nessa VPS.
- Ao atualizar o Flutter, trocar versão **e** sha256 em
  `tooling/ci/gitlab/flutter.sh`; ao atualizar o Playwright, trocar a imagem
  do job `hub`. Repetir no `ci.yml` enquanto os dois existirem.

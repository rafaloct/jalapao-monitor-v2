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

1. **Importar** `rafaloct/jalapao-monitor-v2` do GitHub no grupo da TrioVia. O
   importador mantém a visibilidade de origem (público): mudar para **privado**
   logo depois, antes de habilitar runner. Ele traz issues e PRs abertos.
2. **Settings → CI/CD → Runners:** desligar os compartilhados e habilitar o
   runner com a tag `tailnet` no projeto. **Não** habilitar runner que monte
   cofre: nenhum job daqui precisa de segredo.
3. **Settings → Merge requests:** marcar *Pipelines must succeed* e deixar
   desmarcado *Skipped pipelines are considered successful*.
4. **Repository → Protected branches:** `main` sem push direto.
5. Rodar **Build → Pipelines → Run pipeline** na `main` e guardar o link como
   evidência na #14.
6. Fazer a virada dos merges, abaixo.

## Virada dos merges

**Decisão de Rafael em 2026-12-25: os merges passam para o GitLab** e o GitHub
vira espelho. Vale a partir do passo 5; até lá, a `main` do GitHub manda.

O espelho é obrigatório: o deploy do Dokploy e os workflows de APK/Play leem o
GitHub. Hoje ele **seria recusado**: o ruleset `main-core-protection` exige PR
na `main` e não tem exceção (conferido em 2026-12-25).

1. Decidir os PRs abertos no GitHub e só então importar (Ativação, 1 a 5). Se a
   `main` do GitHub mudar depois da importação, igualar a do GitLab antes de
   ligar o espelho.
2. GitLab, **Settings → Repository → Mirroring repositories**: destino
   `ssh://git@github.com/rafaloct/jalapao-monitor-v2.git`, direção *Push*,
   autenticação *SSH public key*, marcar **Mirror only protected branches** (o
   GitHub é público: sem isso, todo branch de trabalho seria publicado).
   Marcar também **Keep divergent refs**: sem ela, o padrão do GitLab é
   **sobrescrever** o que houver de diferente no GitHub. Copiar a chave
   **pública** gerada.
3. GitHub, **Settings → Deploy keys**: cadastrar essa chave com escrita. Antes,
   remover outras chaves com escrita que não estejam em uso: a exceção do
   passo 4 vale para todas.
4. GitHub, **Settings → Rules**: **não** pôr a exceção na
   `main-core-protection` inteira, que também barra apagar a `main` e forçar
   push. Criar a regra `main-exige-pr` só com *Require a pull request*, com
   *Deploy keys* na *Bypass list*; depois retirar essa exigência da
   `main-core-protection`, que fica sem exceção para ninguém.
5. Provar com um MR pequeno só de documentação: pipeline verde, merge no
   GitLab, mesmo SHA na `main` dos dois lados
   (`git ls-remote <url> refs/heads/main`) e deploy do Hub conferido no
   Dokploy. O pay-api não é publicado por merge
   ([runbook §2.5](DOKPLOY_RUNBOOK.md)).
6. A partir daí, ninguém mescla no GitHub. Se o espelho acusar divergência,
   parar e conciliar; nunca forçar.
7. Em MR próprio, atualizar o que ainda manda usar PR no GitHub: `AGENTS.md`,
   `CICLO_AUTO_DESENVOLVIMENTO.md`, `loop-devin.sh` e
   `tooling/agents/train.sh` e `claim_check.sh`. **Manter os loops parados** entre o passo 5 e
   este, para não mesclarem no lado errado.
8. Depois de alguns MRs verdes, aposentar `ci.yml` em MR próprio.

Releases: criar a tag `app-v*` ou `twa-v*` **no GitHub**, sobre a `main` já
espelhada, como hoje. **Voltar atrás:** desligar o espelho, retirar a exceção
da `main-exige-pr` e retomar os PRs no GitHub; o `ci.yml` continua lá até o passo 8.

## Cuidados

- O runner divide a VPS com o Dokploy. `hub` e `flutter` são pesados (o SDK
  baixa 1,5 GB por execução); limitar a concorrência do runner a 1 ou 2.
- MR de fork não roda: executaria código de terceiros nessa VPS.
- Ao atualizar o Flutter, trocar versão **e** sha256 em
  `tooling/ci/gitlab/flutter.sh`; ao atualizar o Playwright, trocar a imagem
  do job `hub`. Repetir no `ci.yml` enquanto os dois existirem.

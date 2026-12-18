# APK interno assinado via `workflow_dispatch` (sem tag, sem Release)

Roteiro para gerar um APK **interno** do app de campo — assinado com a mesma
chave dos tablets, instalável por cima do staging 2.6.0/20600 — sem
consolidar versão: sem tag `app-v*`, sem GitHub Release, sem atualizar site.
O artefato fica só como artifact do Actions (retenção de 14 dias) e sobe para
a frota de teste pelo MDM (config 6 `Jalapao Staging`).

Contexto (2026-12-18): o APK staging 2.6.0 não tem folio/galeria/sync-down
(entrados na `main` depois da release) e o roteiro de campo em 3 tablets
ficou bloqueado. A rota de tag publicaria Release; o dispatch manual antigo
gerava `versionCode 1` (downgrade recusado) e a condição WIF só aceitava
tags. Este ajuste corrige os dois pontos.

## O que muda no workflow `release-apk`

- `workflow_dispatch` ganha inputs `version_name` (padrão
  `2.6.1-internal`) e `version_code` (padrão `20601`).
- O passo `versão` valida o dispatch: `version_name` precisa ser
  `X.Y.Z-internal[.N]` (sufixo obrigatório, para não confundir com versão
  consolidada) e `version_code` inteiro, `> 20600` (frota 2.6.0) e
  `>= X*10000 + Y*100 + Z`. Ao consolidar uma release acima de 2.6.1,
  atualizar o piso `20600` no workflow.
- `--build-name` passa a ser o `version_name` inteiro (antes removia um
  sufixo `-manual` que não existe mais): o APK interno se identifica como
  `2.6.1-internal`/`20601`, também em `APP_VERSION`.
- O job `publicar` **não muda**: continua `if: startsWith(github.ref,
  'refs/tags/app-v')`. Dispatch nunca cria Release.
- Tag `app-vX.Y.Z` segue exatamente como antes (versão derivada da tag).

Iterações internas seguintes: incrementar os dois, ex.:
`2.6.1-internal.2`/`20602`, `2.6.1-internal.3`/`20603` — mesmo
`versionCode` não atualiza tablet já atualizado.

## Gate 1 — aplicar o patch do workflow (permissão `workflows`)

O App GitHub do conector não tem permissão `workflows` (403 ao escrever
`.github/workflows/*`, mesmo bloqueio do PR #348). Por isso o PR deste ajuste
traz só este roteiro e o patch aplicável no corpo do PR. Quem tem escrita com
permissão de workflows (Rafael/Duet) aplica na branch do PR:

```bash
git fetch origin agent/apk-interno-workflow-dispatch
git checkout agent/apk-interno-workflow-dispatch
# salvar o bloco diff do corpo do PR como release-apk-internal.patch e:
git apply release-apk-internal.patch
git commit -am "ci(release-apk): dispatch interno 2.6.1-internal/20601 sem Release"
git push
```

Patch sobre `.github/workflows/release-apk.yml` blob `35f2a57` (main
`c31f98d`) → `487deca`; `git apply --check` e YAML validados em 2026-12-18.
Depois do push: aguardar CI verde e **merge só com autorização expressa do
Rafael** — o dispatch interno só vale a partir da `main` (ver Gate 2), então
o ajuste precisa estar mesclado antes do primeiro uso.

## Gate 2 — condição WIF para dispatch na `main` (GCP, humano)

O provider `github-actions` (pool `github`) hoje só aceita este repositório
em tags `twa-v*`/`app-v*`. Sem abrir a condição, o dispatch falha no passo
de auth GCP, antes do build. A abertura é mínima: além das tags, aceitar
`workflow_dispatch` **deste workflow, neste repositório, a partir da
`main`**. Quem pode disparar dispatch é quem tem escrita no repositório — o
mesmo nível de confiança de criar uma tag.

Antes de alterar, ler o estado atual (não substituir às cegas: conferir
`attributeMapping` e a condição vigente; se divergirem do esperado, parar e
revisar):

```bash
gcloud iam workload-identity-pools providers describe github-actions \
  --project=jalapao-monitor-v2 --location=global \
  --workload-identity-pool=github

# Conferir também se o binding da service account restringe por atributo
# (ex.: attribute.ref) além do repositório — se restringir, ele também
# precisa aceitar o dispatch, ou a impersonação falha mesmo com o provider aberto:
gcloud iam service-accounts get-iam-policy \
  apk-release@jalapao-monitor-v2.iam.gserviceaccount.com \
  --project=jalapao-monitor-v2
```

Condição alvo (CEL sobre as claims do OIDC do GitHub):

```text
assertion.repository == 'rafaloct/jalapao-monitor-v2' && (assertion.ref.startsWith('refs/tags/app-v') || assertion.ref.startsWith('refs/tags/twa-v') || (assertion.event_name == 'workflow_dispatch' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == 'rafaloct/jalapao-monitor-v2/.github/workflows/release-apk.yml@refs/heads/main'))
```

Aplicar (só a condição; mapping e demais campos intactos):

```bash
gcloud iam workload-identity-pools providers update-oidc github-actions \
  --project=jalapao-monitor-v2 --location=global \
  --workload-identity-pool=github \
  --attribute-condition="assertion.repository == 'rafaloct/jalapao-monitor-v2' && (assertion.ref.startsWith('refs/tags/app-v') || assertion.ref.startsWith('refs/tags/twa-v') || (assertion.event_name == 'workflow_dispatch' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == 'rafaloct/jalapao-monitor-v2/.github/workflows/release-apk.yml@refs/heads/main'))"
```

Rollback da condição: reaplicar a condição anterior registrada no
`describe` (guardar a saída antes de alterar).

## Gate 3 — dispatch e conferência do artefato

Com o workflow mesclado na `main` e a condição WIF ajustada, disparar
(Rafael, pela UI ou `gh` logado):

```bash
gh workflow run release-apk.yml --ref main \
  -f version_name=2.6.1-internal -f version_code=20601
gh run watch   # ou acompanhar em Actions → release-apk
```

Esperado: job `release/apk` verde (testes, feature guard, certificado
conferido contra `CERT_SHA256`), job `release/publicar` **skipped**, nenhum
tag/Release criado. Baixar o artifact `apk` (14 dias de retenção) e conferir
antes de subir ao MDM:

- `jalapao-monitor-staging.apk.sha256` confere com o APK;
- certificado SHA-256 = `9b2bfa40…b39b5` (o workflow já barra outra chave);
- `versionName 2.6.1-internal` / `versionCode 20601` no APK staging.

Usar **só o APK staging** na frota de teste. O artifact também traz o flavor
production com o mesmo `versionCode` — não distribuir: ele atualizaria o app
de produção dos tablets sem ser uma release consolidada.

## Gate 4 — OTA MDM e revalidação em campo

Subir o APK staging interno no MDM como nova `applicationversions` (nome de
arquivo distinto, sem sobrescrever o 2.6.0), apontar o binding da config 6
`Jalapao Staging` para ela e reiniciar só o container Headwind — procedimento
e rollback (binding de volta para a versão 2.6.0/10104; aparelho já
atualizado não faz downgrade) em
`docs/operations/HEADWIND-MDM-SETUP.md` e no registro de campo de
2026-12-18. Aparelhos não são device owner: cada tablet pede o toque
"Instalar".

Com A/B/C em `2.6.1-internal`, reexecutar o roteiro bloqueado: folio
multi-tablet, galeria (#323) e sync-down cruzado (#320) — evidência com
prints guardados para o pacote de release/site, sem publicar nada até o
Rafael aprovar a consolidação.

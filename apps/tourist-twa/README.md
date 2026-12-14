# App do turista "Atrativos do Jalapão" (TWA)

App Android que abre as páginas públicas `/atrativos` do Hub sem barra de
endereço (Trusted Web Activity), gerado com o
[Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap). Issue #268;
ficha da loja em `docs/product/PLAY_STORE_LISTING.md`.

É um app **separado** do app de campo dos monitores (Flutter, em `lib/` e
`android/`, distribuído pelo MDM). Pacote, chave e conta são outros.

## O que fica no git

Só `twa-manifest.json`, este README e o `.gitignore`. O projeto Android
(Gradle) é gerado pelo Bubblewrap a partir do `twa-manifest.json` e não é
versionado. **Nenhuma chave, keystore, senha, APK ou AAB entra no git.**

## Decisões (14/12/2026, mantenedor)

| Item | Valor |
|---|---|
| Pacote | `org.triovia.jalapao.atrativos` (não muda depois de publicado; nunca o do app de campo, `br.gov.to.jalapao.jalapao_monitor`) |
| Origem pública | `guia.triovia.org`, servindo o mesmo Hub; a raiz `/` desse host redireciona para `/atrativos` |
| Conta na Play | conta do mantenedor; criar a conta, pagar a taxa e aceitar os termos é passo dele |
| Chave de upload | nova, só deste app, fora do repositório, com Play App Signing ativado |

O único placeholder que sobra no `twa-manifest.json` é
`<CAMINHO_FORA_DO_REPOSITORIO>`: a pasta, **fora deste repositório**, onde
fica a chave de upload. Troque só na sua cópia local, sem commitar.

A chave de upload é nova, só deste app, e fica fora do repositório e de
qualquer documento. Com o Play App Signing ativo, a Play guarda a chave de
assinatura do app; a chave de upload só envia versões. Para criá-la (o
`keytool` pede as senhas no terminal; não as escreva em arquivo):

```bash
keytool -genkeypair -v -keystore <CAMINHO_FORA_DO_REPOSITORIO>/atrativos-upload.jks \
  -alias atrativos-upload -keyalg RSA -keysize 2048 -validity 10000
```

## Build

Pré-requisitos: Node 18+, e o Bubblewrap instala JDK e Android SDK na
primeira execução.

```bash
npm install -g @bubblewrap/cli
cd apps/tourist-twa

# Gera o projeto Android a partir do twa-manifest.json (depois de trocar o caminho da chave na sua cópia).
bubblewrap update --skipVersionUpgrade

# Gera app-release-bundle.aab (para a Play) e app-release-signed.apk (teste local).
# Pede as senhas da chave no terminal; não as escreva em arquivo.
bubblewrap build
```

Para começar do zero a partir do manifesto publicado, em vez do
`twa-manifest.json` daqui:

```bash
bubblewrap init --manifest=https://guia.triovia.org/atrativos/manifest.webmanifest
```

## Digital Asset Links

O Hub publica `/.well-known/assetlinks.json` lendo duas variáveis de ambiente
do serviço (Dokploy, serviço do Hub):

| Variável | Valor |
|---|---|
| `TWA_PACKAGE` | `org.triovia.jalapao.atrativos` |
| `TWA_SHA256_FINGERPRINTS` | impressões digitais SHA-256, separadas por vírgula: a da chave de assinatura do app na Play (Play Console → Integridade do app) e, para testar o APK local, a da chave de upload |

Sem as duas, a resposta é `[]` e o app abre com barra de endereço. Para ver a
impressão digital da chave de upload:

```bash
keytool -list -v -keystore <CAMINHO_FORA_DO_REPOSITORIO>/atrativos-upload.jks -alias atrativos-upload
```

Verificação oficial do Google:

```
https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://guia.triovia.org&relation=delegate_permission/common.handle_all_urls
```

## Publicação

Criar a conta de desenvolvedor, aceitar termos, preencher a declaração de
dados e enviar a ficha são passos do mantenedor (§11 da ficha). Ordem:
teste interno → teste fechado → produção.

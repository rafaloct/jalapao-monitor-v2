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

## Antes do primeiro build (decisões do mantenedor)

O `twa-manifest.json` usa placeholders até estas decisões serem tomadas
(ver a tabela "Decisões do mantenedor" na issue #268):

| Placeholder | O que é |
|---|---|
| `<PACOTE_TWA>` | Nome do pacote. Não muda depois de publicado. Nunca o do app de campo (`br.gov.to.jalapao.jalapao_monitor`). |
| `<ORIGEM_PUBLICA>` | Host público só do turista (ex.: um subdomínio), sem `https://` e sem caminho. |
| `<CAMINHO_FORA_DO_REPOSITORIO>` | Pasta, **fora deste repositório**, onde fica a chave de upload. |

A chave de upload é nova, só deste app, e fica fora do repositório e de
qualquer documento. Com o Play App Signing ativo, a Play guarda a chave de
assinatura do app; a chave de upload só envia versões.

## Build

Pré-requisitos: Node 18+, e o Bubblewrap instala JDK e Android SDK na
primeira execução.

```bash
npm install -g @bubblewrap/cli
cd apps/tourist-twa

# Gera o projeto Android a partir do twa-manifest.json (depois dos placeholders trocados).
bubblewrap update --skipVersionUpgrade

# Gera app-release-bundle.aab (para a Play) e app-release-signed.apk (teste local).
# Pede as senhas da chave no terminal; não as escreva em arquivo.
bubblewrap build
```

Para começar do zero a partir do manifesto publicado, em vez do
`twa-manifest.json` daqui:

```bash
bubblewrap init --manifest=https://<ORIGEM_PUBLICA>/atrativos/manifest.webmanifest
```

## Digital Asset Links

O Hub publica `/.well-known/assetlinks.json` lendo duas variáveis de ambiente
do serviço (Dokploy, serviço do Hub):

| Variável | Valor |
|---|---|
| `TWA_PACKAGE` | o mesmo `<PACOTE_TWA>` |
| `TWA_SHA256_FINGERPRINTS` | impressões digitais SHA-256, separadas por vírgula: a da chave de assinatura do app na Play (Play Console → Integridade do app) e, para testar o APK local, a da chave de upload |

Sem as duas, a resposta é `[]` e o app abre com barra de endereço. Para ver a
impressão digital da chave de upload:

```bash
keytool -list -v -keystore <CAMINHO_FORA_DO_REPOSITORIO>/atrativos-upload.jks -alias atrativos-upload
```

Verificação oficial do Google:

```
https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<ORIGEM_PUBLICA>&relation=delegate_permission/common.handle_all_urls
```

## Publicação

Criar a conta de desenvolvedor, aceitar termos, preencher a declaração de
dados e enviar a ficha são passos do mantenedor (§11 da ficha). Ordem:
teste interno → teste fechado → produção.

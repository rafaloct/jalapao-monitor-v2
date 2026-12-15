---
name: preservar-funcionalidades
description: Use ao alterar, remover, esconder, mover ou reorganizar qualquer tela, botão, menu, rota ou fluxo do app de campo (Flutter, lib/) ou do Hub (hub/src/app, hub/src/components), ao criar uma funcionalidade nova, ao mexer em layout responsivo (larguras de celular/tablet) e antes de publicar um APK ou atualizar tablets. Garante que nada já desenvolvido suma sem decisão explícita e que toda versão nova seja gerada e testada pelo pipeline, não à mão.
---

# Preservar funcionalidades e publicar versões sem perder nada

Decisão do mantenedor (15/12/2026): **nenhuma funcionalidade já desenvolvida
pode sumir do app ou do Hub, a menos que tenha sido superada por outra** —
e isso precisa estar escrito no mesmo PR. Motivo: o tablet chegou a ficar sem
funções prontas (APK antigo instalado; menu do painel escondido abaixo de
1024 px sem alternativa).

## O inventário é a fonte de verdade

`docs/funcionalidades.json` lista cada funcionalidade com:

- `id` (`app.*` ou `hub.*`), `nome`, `onde` (app) ou `rota` (Hub);
- `ancoras`: arquivo + trecho de código que é o **ponto de entrada**
  (o botão, a rota, o `Navigator.push`, o link do menu);
- `status`: `ativa` ou `superada` (com `superada_por`);
- no Hub, `links_visiveis`: textos de link que precisam ser alcançáveis em
  390, 800 e 1280 px (direto ou pelo botão "Menu").

## Ao mudar qualquer tela, botão, menu ou rota

1. Rode `python3 tooling/ci/feature_guard.py --base origin/main` antes de
   abrir o PR. É o mesmo check do CI (`ci/docs-integrity`).
2. **Criou** algo → acrescente a entrada no inventário (com âncora real).
3. **Moveu/renomeou** → atualize a âncora; o `id` não muda.
4. **Removeu/escondeu de propósito** → não apague a entrada: marque
   `"status": "superada"` e `"superada_por": "<id novo ou PR>"`, e explique
   no PR por que a nova cobre a antiga. Sem isso o CI falha — de propósito.
5. **Layout responsivo** → nunca esconder navegação (`hidden lg:flex` e
   afins) sem alternativa visível (botão Menu, aba, lista). O teste
   `hub/e2e/alcance.spec.ts` abre cada rota do inventário nas três larguras.
6. Nunca "consertar" o CI apagando âncora, entrada ou teste: a falha é o
   aviso de que algo pronto ia sumir.

## Ao gerar e instalar versões do app de campo

- APK de campo sai **só** do workflow `release-apk` (release `app-vX.Y.Z`
  no GitHub), assinado com a mesma chave dos tablets (Secret Manager via
  WIF). Build local é para teste e aparece como "dev" na tela
  **Sobre esta versão** (escolha do local → ícone ⓘ).
- Antes de instalar num tablet, confira a fila Hive/outbox vazia (regra do
  mantenedor) e, depois, abra "Sobre esta versão": versão, commit e lista
  de funcionalidades precisam bater com a release.
- `pubspec.yaml` `version:` sobe a cada release (versionCode maior), senão
  MDM/Obtainium não reconhecem a atualização.

## Checklist de PR

- [ ] `feature_guard.py --base origin/main` ok
- [ ] inventário atualizado (nova / movida / superada com motivo)
- [ ] Hub: `npm test` e `bash e2e/run.sh` (inclui alcance em 3 larguras)
- [ ] App: `flutter test test/models test/widgets test/services/...`
- [ ] nenhuma funcionalidade ativa sem ponto de entrada visível

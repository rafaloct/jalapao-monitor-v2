# Roteiro operacional — Instalação, atualização e vinculação dos tablets

- **Tarefa:** [Issue #288](https://github.com/rafaloct/jalapao-monitor-v2/issues/288) (Entrega 2 da ordem de 2026-12-14 em [#215](https://github.com/rafaloct/jalapao-monitor-v2/issues/215)).
- **Quem executa:** coordenação do projeto ou gestor do atrativo.
- **Quando executar:** **sempre num horário sem fila** (fora do turno ou antes da abertura, com internet estável e bateria carregada).
- **Versão resumida para campo:** rota `/baixar` do Hub (orientações diretas para quem está com o tablet na mão).
- **Status:** documentação operacional vigente (`app-v2.4.0` em produção).

---

## 1. Pré-checagem obrigatória: 0 pendências antes de instalar

**Regra de ouro:** nunca instale, atualize ou reinstale APK com registros esperando envio na fila local (Hive/outbox). Se houver pendências que não sobem, **pare e avise a coordenação**.

### 1.1 Tablets a partir da versão 2.4.0 (pelo painel)

1. Abra `/painel` e entre na aba **Tablets**.
2. Localize a linha do tablet (`TAB-01`, `TAB-02`, etc.).
3. Confirme que:
   - a coluna **Pendentes** está em **`0`**;
   - a coluna **Último aviso (BRT)** está recente;
   - a coluna **Situação** não aponta erro de envio.

### 1.2 Sem acesso à aba Tablets (ou app anterior à 2.4.0)

1. Olhe o selo no topo da tela do app no tablet.
2. Só siga se o selo mostrar **`Sync OK`**.
3. Se mostrar **`N pend.`** (por exemplo `3 pend.`) ou **`Offline`**:
   - conecte o tablet à internet (Wi-Fi ou 4G);
   - toque no selo para forçar o envio na hora;
   - aguarde o selo voltar para **`Sync OK`** antes de iniciar a instalação.

---

## 2. De onde vem o APK oficial

Todo APK de campo sai exclusivamente do workflow [`.github/workflows/release-apk.yml`](../../.github/workflows/release-apk.yml) (tags `app-vX.Y.Z`), assinado com o certificado dos tablets (`CERT_SHA256` validado no pipeline). Não instale builds locais de desenvolvimento em tablets de produção.

- **Produção (tablets de campo):**
  `https://github.com/rafaloct/jalapao-monitor-v2/releases/latest/download/jalapao-monitor.apk`
- **Staging (bancada e testes):**
  `https://github.com/rafaloct/jalapao-monitor-v2/releases/latest/download/jalapao-monitor-staging.apk`

Opcionalmente, confira a integridade comparando o SHA-256 do arquivo baixado com o `.sha256` publicado na mesma release.

---

## 3. Os dois caminhos de instalação e atualização

Com **0 pendências** confirmadas (§1) e **sem fila no posto**, escolha um dos caminhos abaixo.

### Caminho A — Pelo Headwind MDM (sem cabo)

1. A coordenação publica a versão nova (com `versionCode` maior que o instalado) na configuração do tablet no painel do Headwind MDM (ver [HEADWIND-MDM-SETUP.md](HEADWIND-MDM-SETUP.md) §10).
2. No próximo ciclo de checagem (~1 min com internet), o agente do MDM baixa o APK automaticamente.
3. Como os tablets de campo estão em **modo permissivo (não são *device owner*)**, a instalação **não é silenciosa**: o Android abre a tela pedindo confirmação.
4. No tablet, toque em **Instalar**.
5. Se o **Google Play Protect** exibir alerta de verificação:
   - toque em **Mais detalhes**;
   - toque em **Instalar sem análise**.

### Caminho B — Pelo cabo USB (`adb install -r`)

Use quando o aparelho estiver na base com depuração USB ativada ou quando o MDM não puder entregar na hora:

```bash
adb devices
adb install -r jalapao-monitor.apk
```

- A flag `-r` atualiza o app por cima mantendo a fila local, a configuração do `tablet_id`, o local escolhido e a conta vinculada.
- **Nunca desinstale o app** (`adb uninstall` ou remoção manual pelo Android) e **nunca limpe os dados/armazenamento do app**: isso apaga dados locais ainda não enviados e obriga a reconfigurar o tablet do zero.
- **Exceção de assinatura diferente:** se o tablet ainda estiver com um APK antigo assinado com outra chave (por exemplo, um build local anterior à release assinada), o `adb install -r` recusa por incompatibilidade de assinatura. Nesse caso, só é permitido desinstalar após confirmar **0 pendências** na outbox (§1) e autorização da coordenação.

---

## 4. Voltar de versão (downgrade) não funciona

- **O Android bloqueia instalar uma versão mais antiga (`versionCode` menor) por cima de uma versão mais nova** (`INSTALL_FAILED_VERSION_DOWNGRADE`).
- **Não desinstale** o app para tentar instalar a versão antiga de volta.
- **Qual é a saída:** se a versão nova apresentou problema, corrigir no código e publicar uma **versão ainda mais nova** (nova tag `app-vX.Y.(Z+1)` pelo workflow `release-apk`, com `versionCode` maior) para instalar por cima pelo MDM ou por `adb install -r`.

---

## 5. Primeiro uso: vincular a conta `posto-NN` e conferir no painel

Em instalações novas (ou após instalação limpa autorizada), a primeira abertura pede apenas o ID do tablet (ex.: `TAB-01`). Toque em **SALVAR E INICIAR**. A conta do posto **não** é vinculada automaticamente.

1. Depois de salvar o ID, veja em qual tela o tablet parou:
   - **Aviso amarelo “Nenhum local aprovado vinculado a este tablet”**: é a tela de espera de um tablet novo ou sem locais baixados. Enquanto a conta não estiver vinculada, a própria faixa mostra o botão **VINCULAR CONTA DO POSTO**. Toque nele.
   - **Tela SELECIONAR LOCAL DE MONITORAMENTO**: toque no ícone de crachá (**Conta do posto**) no cabeçalho.
2. Na janela **Vincular conta do posto**, informe o e-mail `posto-NN` e a senha entregues pela coordenação e toque em **VINCULAR**.
   - A credencial fica salva no armazenamento seguro do Android e o app renova o token sozinho.
   - Quem opera o turno não precisa digitar senha depois. **Nunca** envie ou anote senhas em chat público ou papel.
   - Se aparecer **“E-mail ou senha incorretos”**, confira a conta com a coordenação. Se aparecer **“Sem conexão com o servidor”**, conecte o tablet à internet e tente de novo. Com o acesso anônimo fechado, o tablet novo não baixa os locais enquanto a conta não estiver vinculada.
3. Quando o vínculo conclui, a janela fecha e o app mostra a confirmação **Tablet vinculado a ...**. Ele já começa a baixar os locais ativos na hora, sem esperar o próximo ciclo.
   - Se o download encontrar local ativo, a tela de seleção aparece. Escolha o local de trabalho deste tablet (ex.: fervedouro, cachoeira, pousada, restaurante, fazenda ou chácaras).
   - Se o aviso amarelo continuar, a conta já está vinculada (o botão grande some), mas ainda não há local aprovado no tablet. Peça ao gestor para aprovar e vincular um local; depois da aprovação, aguarde o próximo download automático de locais (até ~1 min com internet).
4. Opcionalmente, toque no ícone **`ⓘ` (Sobre esta versão)** no cabeçalho para conferir a versão (`appVersion`), o commit (`gitSha`) e a lista de funcionalidades do APK instalado.
5. Aguarde um ciclo de sincronização (~30 s) ou toque no selo no topo do app para sincronizar na hora.
6. Abra `/painel` → aba **Tablets** e confirme que o tablet aparece com:
   - **Versão** esperada (ex.: `2.4.0`);
   - **Conta** exibindo o identificador **`posto-NN`** (e não *Sem conta*);
   - **Pendentes** igual a **`0`**;
   - **Último aviso (BRT)** recente e **Situação** **`Em dia`**.

---

## 6. Referências

- Rota pública com instruções resumidas no Hub: `/baixar` (`hub/src/app/baixar/page.tsx`)
- Runbook de infraestrutura e backend: [DOKPLOY_RUNBOOK.md](DOKPLOY_RUNBOOK.md)
- Política de atualização da frota: [FLEET_UPDATE_POLICY.md](FLEET_UPDATE_POLICY.md)
- Setup e histórico do Headwind MDM: [HEADWIND-MDM-SETUP.md](HEADWIND-MDM-SETUP.md)
- Fluxo de release assinada: [`.github/workflows/release-apk.yml`](../../.github/workflows/release-apk.yml)

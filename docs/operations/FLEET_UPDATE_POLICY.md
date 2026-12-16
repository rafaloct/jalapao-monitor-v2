# Política de atualização da frota — canal, janelas e rollback

- **Tarefa:** [Issue #112](https://github.com/rafaloct/jalapao-monitor-v2/issues/112)
  (tarefa 14.5 do epic #14, decomposição em
  [`docs/proposals/EPIC_DECOMPOSITION.md`](../proposals/EPIC_DECOMPOSITION.md)),
  executada no ciclo de auto-desenvolvimento sobre `develop`.
- **Escopo:** política de atualização do **software nos dispositivos de
  campo** — principalmente o app Flutter nos tablets; `tv_display` herda as
  mesmas regras quando existir como app; periféricos mediados
  (`thermal_printer`, `qr_reader`) não se autoatualizam (§2). Rollback de
  **backend** (código, schema, `pb_data`) já está coberto no
  [runbook Dokploy §5](DOKPLOY_RUNBOOK.md) — referenciado, não duplicado.
- **Depende de:** avaliação OTA da
  [#53](https://github.com/rafaloct/jalapao-monitor-v2/issues/53) — o draft PR
  [#80](https://github.com/rafaloct/jalapao-monitor-v2/pull/80) foi **fechado
  sem merge** porque a distribuição OTA de APKs passou a ser feita pelo
  **Headwind MDM** ([HEADWIND-MDM-SETUP.md](HEADWIND-MDM-SETUP.md)). Os itens
  `CONDICIONAL` de §3.2/§8.1/§9 ficam mantidos apenas como referência histórica
  caso um canal de *code push* Dart (Shorebird) volte a ser avaliado.
- **Status:** política operacional atualizada em 2026-12-16 — a assinatura
  de release e o canal de distribuição já estão implantados via
  [`.github/workflows/release-apk.yml`](../../.github/workflows/release-apk.yml),
  **Headwind MDM** e links fixos `releases/latest/download` (procedimento de
  campo em [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md)). Controles
  que dependem da futura API v1 (`min_app_version`, `fleet_alert`) permanecem
  `PROPOSED`.

## 1. Baseline observado

| Fato | Fonte |
|---|---|
| Flavors Android `staging`/`production` (`applicationId` distinto; `--flavor` obrigatório) | `android/app/build.gradle.kts`, [ENVIRONMENTS.md §3](ENVIRONMENTS.md) |
| Backend por build: `--dart-define-from-file=env/<ambiente>.local.json` (`PB_URL` → `AppConfig.pbUrl`) | ENVIRONMENTS.md §2–§3 |
| Assinatura de release (`release-apk`) | `android/app/build.gradle.kts` (`signingConfigs.release` via `android/key.properties`, gerada no CI a partir do GCP Secret Manager via WIF e conferida contra `CERT_SHA256` em `.github/workflows/release-apk.yml`). Build local sem `key.properties` usa chave de debug só para desenvolvimento |
| Canal de distribuição do APK aos tablets | **Headwind MDM** ([HEADWIND-MDM-SETUP.md](HEADWIND-MDM-SETUP.md), modo permissivo com toque humano em "Instalar"), **GitHub Releases** (`release-apk`, link fixo `releases/latest/download/jalapao-monitor.apk` e `jalapao-monitor-staging.apk`, também consumido em `/baixar` via `APP_APK_URL`) e **cabo USB** (`adb install -r`, ver [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md)) |
| Serviço OTA / *code push* Dart | **nenhum configurado** — Shorebird avaliado na #53 e descartado para esta etapa (PR #80 fechado sem merge; distribuição OTA de APKs feita pelo Headwind MDM) |
| Configuração remota via PocketBase | **não implementada** — nenhum contrato de remote config no checkout |
| Versão do app por dispositivo | Heartbeat mínimo v0 implementado (`device_status`, migration `1797700000_dev1_device_status.js`, PR #279), exibindo versão, SHA, conta `posto-NN`, pendências e último aviso na aba **Tablets** do `/painel`; reconciliação formal de inventário e `os_version` continuam futuras |
| Offline-first: fila local em Hive, sync 30s sob demanda | `lib/services/sync_service.dart`, ADR §5 |
| Cobertura irregular por desenho (`coverage_class` do site) | `device-heartbeat.md` §4 |

## 2. O que esta política cobre — e o que não cobre

| Objeto | Coberto aqui? | Onde |
|---|---|---|
| App Flutter do `tablet` | sim — canal, janelas, rollback | este documento |
| App do `tv_display` (futuro, epic #6) | sim — herda regras do tablet quando existir | este documento |
| `thermal_printer` / `qr_reader` | **não** — sem credencial nem autoatualização; firmware/software do periférico é manutenção física (`#manual`) | [`device-lifecycle.md`](../contracts/device-lifecycle.md) §2 |
| `camera` / media gateway | **não** — `BLOCKED` até D2/D3 (epic #10) | `device-heartbeat.md` §2 |
| OS/firmware do tablet (Android) | parcial — §8.4; update de sistema é ação humana agendada, nunca automática | este documento |
| PocketBase/Hub/Traefik (backend) | **não** — rollback e janelas próprios | DOKPLOY_RUNBOOK §5 |
| `router` (4G do site) | **não** — equipamento de rede, `#manual` | inventário |

## 3. Canais de atualização

### 3.1 Canal base — release/APK assinada via `release-apk`, MDM e cabo (vigente, obrigatório)

Toda frota parte de uma **release binária por flavor** gerada pelo workflow
[`.github/workflows/release-apk.yml`](../../.github/workflows/release-apk.yml)
(tag `app-vX.Y.Z`, com `versionCode` crescente) e assinada com a chave de
produção dos tablets (validada contra `CERT_SHA256` no próprio pipeline). É o
único canal que cobre código nativo, assets, versão do Flutter, plugins,
configuração Android e recuperação de aparelho.

Canais ativos de entrega do APK assinado:

- **Headwind MDM** ([HEADWIND-MDM-SETUP.md](HEADWIND-MDM-SETUP.md)): distribuição
  OTA na configuração dos tablets. Como os aparelhos operam em modo permissivo
  (não são *device owner*), o Android exibe o diálogo de confirmação e exige
  toque humano em **Instalar** (e **Mais detalhes → Instalar sem análise** se o
  Play Protect pedir).
- **Links fixos de release no GitHub** (`releases/latest/download/jalapao-monitor.apk`
  para produção e `releases/latest/download/jalapao-monitor-staging.apk` para
  staging), usados pelo MDM, por eventual Obtainium e pela rota `/baixar` do Hub
  (quando `APP_APK_URL` está configurado).
- **Cabo USB (`adb install -r`)**: fallback presencial na base preservando
  dados locais. O roteiro passo a passo está em
  [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md).

### 3.2 Canal OTA candidato — Shorebird Code Push (`CONDICIONAL` / encerrado na #80)

> **Atualização (2026-12-16):** o PR #80 (avaliação Shorebird) foi fechado sem
> merge após a implantação do **Headwind MDM** para entrega OTA de APKs. A
> seção abaixo permanece apenas como referência condicional caso *code push*
> Dart volte a ser avaliado no futuro.

A pesquisa #53 recomenda **avaliar Shorebird em experimento isolado de
`staging`** para correções de código Dart, mantendo a release/APK como base
obrigatória. Esta política adota essa direção como **candidata**:
**nenhum** patch OTA é publicado em nenhum ambiente até que o gate de
adoção da #53 (§9) seja cumprido e o canal seja declarado `VIGENTE` por
revisão deste documento.

Propriedades do canal candidato que moldam as regras abaixo (fatos da
pesquisa #53, a reconfirmar na adoção):

- `app_id` por flavor — patch de `staging` e de `production` são trilhas
  separadas; nunca promover patch cruzando flavor.
- Patch aplica-se ao **próximo início do processo** do app — não ao
  reinício de Activity; tablet que não mata o processo não pega o patch.
- Dispositivo **offline** não baixa patch: roda a última versão instalada
  até voltar à rede — atualização é *catch-up*, nunca *push*.
- Primeiro boot de instalação nova roda a **release base**, não o último
  patch.
- Rollback remoto impede downloads novos e orienta retorno à versão
  anterior — **só surte efeito quando o aparelho volta a falar com o
  servidor**; offline exige recuperação local (§8.2).

### 3.3 O que nunca é canal de atualização

- **Configuração remota (PocketBase):** se um dia existir, cobre parâmetros
  operacionais versionados — nunca correção de código (pesquisa #53).
- **Sync de dados:** o ciclo de sincronização não transporta código; um
  patch não corrige nem confirma dados de negócio.
- **Hive/estado local:** nenhuma atualização zera, migra silenciosamente ou
  reformata o armazenamento local — §6.2.

## 4. Versionamento e compatibilidade

1. **Release base por flavor:** toda trilha começa em `release <versão>`
   por flavor, registrada com SHA exato do build. O mesmo SHA gera os dois
   flavors — só `env/*.local.json` e `applicationId` diferem
   (ENVIRONMENTS.md §5, critério de promoção).
2. **Patch só sobre a release exata:** patch é gerado do código+config da
   release alvo, nunca de `develop` "corrente". Diferença de base entre
   release instalada e patch = inválido.
3. **Não-patchável → nova release:** mudança nativa, asset, plugin com
   código nativo, versão do Flutter, `AndroidManifest`, flavor — exigem
   release nova, mesmo com OTA vigente.
4. **`dart-define` por patch é proibido por padrão:** a pesquisa #53
   confirma que valores de `--dart-define` **podem** mudar por patch —
   trocar `PB_URL` assim contorna o isolamento de ambientes. Trocar
   backend = **nova release** com o env correto, sem exceção.
5. **Contratos são não-patcháveis sem tarefa própria:** schema Hive,
   formato de fila/outbox, contratos de eventos (`docs/contracts/`), tipos
   da taxonomia e payload de heartbeat não mudam por patch — exigem release
   com migração compatível e teste de retomada (exigência do projeto, §6.2).
6. **Versão mínima suportada:** quando a API v1 (#116) existir, o servidor
   pode declarar `min_app_version`; dispositivo abaixo dela entra em
   `maintenance` e recebe atualização manual — mecanismo futuro, hoje a
   divergência é apenas *finding* (§6.4).
7. **Fato de versão é o heartbeat:** `app_version`/`os_version` reportados
   na batida reconciliam o inventário (`device-heartbeat.md` §3.1) — é a
   fonte de verdade do "o que está rodando", não a expectativa do deploy.

## 5. Anéis de rollout

Frota prevista pequena (~10 atrativos, 1 tablet/atrativo + reserva). Anéis
substituem percentuais — a unidade é o **dispositivo** e a promoção entre
anéis é sempre decisão humana registrada (§7):

| Anel | Alvo | Conteúdo | Critério de saída |
|---|---|---|---|
| **R0 — bancada** | 1 tablet não operacional da reserva/laboratório | release nova ou patch de staging | smoke manual: login/pareamento, check-in, fila, sync offline→online |
| **R1 — staging em campo** | todos os dispositivos flavor `staging` | release/patch já validado no R0 | 24h com heartbeat OK, `app_version` convergido, zero crash reportado |
| **R2 — canário de produção** | 1 atrativo de produção com **melhor cobertura** declarada (`coverage_class=continuous`) | patch/release de produção | 48h operando sem anomalia + fechamento diário íntegro |
| **R3 — frota** | demais tablets de produção em levas | idem | convergência de `app_version` via heartbeat em ≤24h por leva |

- `tv_display` entra no mesmo anel do tablet hospedeiro do atrativo.
- Rollout de **release** (APK) pelo Headwind MDM permite entrega remota do
  binário, mas como os tablets não são *device owner* a confirmação em tela
  (**Instalar**) exige operação local num horário sem fila — na prática os
  anéis seguem a ordem de liberação e contato com cada posto (ver
  [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md)).
- Um anel nunca avança com `fleet_alert` aberto no alvo nem com
  `pending_outbox_count > 0` não explicado (dado preso ≠ falha de update,
  mas impede leitura do resultado — `device-heartbeat.md` §8.1).

## 6. Janelas de atualização

### 6.1 Janelas normativas

| Janela | Quando (BRT, `America/Sao_Paulo`) | Uso |
|---|---|---|
| **W-BASE** | dia útil, 19:00–22:00, com o dispositivo **na base/cobertura** e fora de turno | releases (APK), patch de staging R1, recuperação local |
| **W-CANÁRIO** | início de semana operacional, após fechamento do dia anterior, antes do primeiro turno | R2 — permite observar um dia inteiro antes do fim de semana/turno seguinte |
| **W-FROTA** | mesma faixa da W-CANÁRIO, em levas | R3 |
| **W-EMERGÊNCIA** | qualquer horário, só para rollback de patch crítico (P0) | §8.1 — exige registro e post-mortem |

Regras:

1. **Nunca durante turno/coleta:** atualização proibida com sessão de
   monitoramento aberta, fila ativa (`queued`/`visiting`) ou dentro da
   `operating_window` do site (`device-heartbeat.md` §4) — a atualização
   espera o fechamento diário e o sync da outbox (`pending_outbox_count=0`
   ou divergência explicada).
2. **Fora de campo é o padrão:** o momento seguro para mexer no app é o
   dispositivo na base, carregando, em cobertura — não no atrativo durante
   operação.
3. **Freeze de campo:** das **72h anteriores a uma saída a campo/teste de
   campo** até o retorno à base, nenhuma atualização — exceto patch P0 com
   aprovação expressa do mantenedor (W-EMERGÊNCIA). A janela protege a
   coleta: nenhuma correção vale um dia de campo perdido por bug de update.
4. **Catch-up de quem estava offline:** dispositivo sem rede na janela
   recebe o patch ao reconectar (comportamento do canal §3.2) — o patch
   aplica no próximo início de processo; a operação orienta o operador a
   reiniciar o app **após o fechamento do dia** de retorno à cobertura,
   nunca no meio do turno.
5. **Teto de divergência:** `max_silence` do tablet é 26h
   (`device-heartbeat.md` §5); após uma janela de frota, `app_version` deve
   convergir em ≤24h por dispositivo contactável. Quem não convergiu em
   48h úteis vira *finding* → `state=maintenance` + atualização manual na
   próxima passagem pela base.
6. **Versões mistas são transitórias, não estado final:** durante rollout,
   frota em N versões é esperada por ≤72h; divergência persistente além
   disso é anomalia registrada no inventário.

### 6.2 Proteção de dados durante qualquer atualização

- Patch ou release **nunca** reformata Hive nem apaga a outbox. Atualizar
  não é backup nem limpeza.
- Nenhum patch migra schema local: se a mudança exige migração, é release
  com teste de retomada (§4.5) — o aparelho continua coletando na versão
  antiga até a janela.
- Desinstalar/reinstalar (rollback de release, §8.2) **perde o estado
  local** — só após confirmar `pending_outbox_count=0` no último heartbeat
  ou aceite explícito e registrado da perda pendente.

## 7. Procedimento release → patch → promoção

Pipeline normativo (válido já hoje para releases; os passos `OTA:` valem
quando o canal §3.2 for `VIGENTE`):

1. **Registrar intenção:** issue/PR do rollout com motivo, SHA, flavor(s),
   anéis alvo e janela — o registro é a evidência (§7.1).
2. **Release base:** build por flavor do mesmo SHA (`--dart-define-from-file`
   correto), assinatura release, smoke no R0. `OTA:` publicar como release
   Shorebird do flavor.
3. **Verificar patchabilidade:** diff da release anterior → candidato;
   qualquer item de §4.3–§4.5 rebaixa o plano para "release nova".
4. `OTA:` **gerar patch** sobre a release exata do passo 2; testar no R0
   (instala release, confirma patch aplicado no segundo início de
   processo).
5. **R1 staging:** aplicar nos dispositivos staging; critério de saída da
   tabela §5.
6. **Promoção = gate humano:** produção (`R2`→`R3`) só com aprovação do
   mantenedor registrada na issue do rollout. `OTA:` usar *track* de
   produção (ou publicação direta) — nunca o track de staging.
7. **Convergência:** acompanhar `app_version` via heartbeat; encerrar a
   janela com o registro atualizado (tabela §7.1) ou abrir rollback.

### 7.1 Registro de rollout (template)

Cada rollout registra, na issue/PR que o autorizou:

| Campo | Conteúdo |
|---|---|
| `release` / `patch` | versão da release base e, `OTA:`, id do patch |
| `flavor` / `sha` | `staging`\|`production`; SHA do build |
| `anéis` | R0→R3 executados, com datas e responsável |
| `janela` | W-BASE/W-CANÁRIO/W-FROTA/W-EMERGÊNCIA + horário BRT |
| `alvos` | `device_id`s do inventário |
| `resultado` | convergência `app_version` (heartbeat), anomalias, rollback se houve |

## 8. Rollback de app

Decisão humana, nunca automática — mesmo princípio do backend (runbook
§5.2). Três mecanismos, por camada de falha:

### 8.1 Rollback de patch OTA (`CONDICIONAL` — requer canal §3.2)

- **Quando:** patch promovido causa regressão Dart (crash ao usar, fluxo
  quebrado, comportamento errado) **e o app ainda abre**.
- **Como:** rollback remoto no serviço → novos downloads param; ao próximo
  ciclo de checagem, o aparelho retorna à versão anterior — que aplica no
  **próximo início de processo**. A operação orienta o reinício do app no
  fim do turno.
- **Limite:** aparelho offline **não recebe a ordem** — continua no patch
  ruim até reconectar. Se a regressão impede a coleta e o aparelho não
  volta à rede, aplica-se §8.2.
- **Registro:** W-EMERGÊNCIA + motivo no registro do rollout + post-mortem
  curto se o patch chegou ao R3.

### 8.2 Recuperação local / rollback de release

- **Quando:** release binária ruim; patch que quebra o **primeiro
  processo** (app não abre); dispositivo corrompido; aparelho offline com
  patch ruim bloqueando a coleta; mudança de `dart-define`/backend mal
  promovida.
- **Como:** o Android não permite instalar uma versão com `versionCode` menor
  por cima de uma versão mais nova (`INSTALL_FAILED_VERSION_DOWNGRADE`), e
  desinstalar apaga o estado local (Hive/outbox). Por isso, **voltar de versão
  não funciona** na prática: nunca desinstale para tentar downgrade.
- **Saída padrão (forward-fix):** corrigir o problema e publicar uma **release
  assinada mais nova** (nova tag `app-vX.Y.(Z+1)` no workflow `release-apk`,
  com `versionCode` maior), atualizando por cima via Headwind MDM ou
  `adb install -r` ([TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md) §4).
- **Exceção extrema (reinstalação limpa):** só após confirmar **0 pendências**
  na aba **Tablets** do `/painel` (ou selo `Sync OK` no app) e autorização
  explícita da coordenação, `state` vira `maintenance` durante e volta a
  `active` após smoke.
- **Dados:** regra de ouro — **sincronizar a outbox antes** de qualquer
  intervenção (`pending_outbox_count=0`); se o app não abre e há pendência,
  aceitar a perda **explicitamente** no registro — nunca silenciosa.

### 8.3 O que rollback nunca faz

- Nunca revoga credencial (`device.revoke`/`report_lost` são do ciclo de
  vida, não do update).
- Nunca toca dados de negócio no backend — divergência de dados causada por
  versão ruim é correção/auditoria de eventos (taxonomia `correct`),
  trilha separada.
- Nunca é disparado por alerta automático — `fleet_alert` informa, humano
  decide.

### 8.4 OS/firmware

Atualização de Android/firmware do tablet é **agendada e humana**:
atualizações automáticas de sistema devem ficar desligadas nos aparelhos de
campo (registrar no provisioning — `device-lifecycle.md`/`#manual`).
Upgrade de OS entra na W-BASE, nunca em véspera de campo, e revalida o
smoke do app antes do aparelho voltar ao atrativo.

## 9. Gate de adoção do canal OTA (compatibilidade com #53)

O canal §3.2 só vira `VIGENTE` quando a avaliação da #53 for aprovada e o
mantenedor abrir/aprovar a tarefa de experimento com (checklist da
recomendação da #53, transcrito para acompanhamento):

- [ ] Canal real de distribuição do APK e quantidade de tablets confirmados
- [ ] Orçamento e termos atuais do serviço reconfirmados (preços mudam)
- [ ] Matriz do que é patchável na versão Flutter do projeto (3.47.7)
- [ ] Estratégia de assinatura de patch e custódia das chaves (§10.2)
- [ ] Procedimento de release/patch/teste/rollback validado em `staging`
      e em tablet descartável (R0) — incluindo o caminho de recuperação
      offline §8.2
- [ ] Verificação das políticas da loja/sideload aplicáveis ao canal real
- [ ] Critérios de go/no-go e responsável nomeado pela promoção

A arquitetura autoritativa (ADR 0001) e a integridade do sync permanecem
gates separados, como registrado na #53.

## 10. Segurança e custódia

1. **Nada de credencial em artefato de atualização:** APK, patch e
   descrição de release não carregam tokens, PINs, segredos ou dados
   pessoais — invariante do modelo (ENVIRONMENTS.md §1, matriz §5.1).
2. **Custódia de chaves:** keystore de release e chave de assinatura de
   patch fora do repositório e fora dos tablets; custódia e recuperação
   são `#manual` do mantenedor. Chave de patch comprometida = congelar OTA
   e reemitir release (pesquisa #53 §segurança).
3. **Canal protegido:** download só por HTTPS do domínio oficial; sideload
   manual exige APK da release assinada e registro de quem instalou.
4. **Trilha auditável:** todo rollout/rollback fica no registro §7.1 —
   quem aprovou, quando, em quais `device_id`s, resultado.

## 11. Limites e fora de escopo

- A assinatura de release (`release-apk`) e a distribuição via Headwind MDM +
  links fixos `releases/latest/download` já existem; Shorebird (`CONDICIONAL`)
  e a API v1 (`min_app_version`, `fleet_alert` completo) permanecem não
  implementados.
- Não cobre backend (runbook §5), periféricos, câmera/media gateway nem
  catálogo operacional (`site_profile`/`operating_calendar` — insumos
  declarados, ver `device-heartbeat.md` §4/§16).
- Quantidade real de tablets, modelo de distribuição e conectividade de
  campo são fatos a confirmar pelo mantenedor — a política usa os valores
  do baseline/roadmap (~10 atrativos) sem presumir hardware.
- Divergência assumida: a issue pede política "compatível com a avaliação
  em review na #53" — este documento adota a **recomendação proposta** na
  #53 (release base + Shorebird em staging) e a marca `CONDICIONAL`; se a
  revisão humana da #53 alterar a recomendação, §3.2/§8.1/§9 são
  atualizados por revisão deste doc.

## 12. Validação deste documento

- Diff restrito a `docs/operations/FLEET_UPDATE_POLICY.md` (escopo da #112).
- Compatibilidade #53: §3.2 espelha a recomendação do documento em revisão
  (release base obrigatória + Shorebird como experimento de staging +
  config remota como complemento); §9 transcreve o gate de adoção
  exigido lá; propriedades operacionais citadas (app_id por flavor,
  próximo início de processo, primeiro boot na release base, rollback
  remoto dependente de contato) são os fatos registrados na pesquisa.
- Aceite da issue: "política compatível com a avaliação OTA em review"
  → §3/§9; "janelas e procedimento de rollback definidos" → §6 e §8
  (janelas normativas + três mecanismos de rollback com regras de dados).
- Consistência interna conferida contra `device-heartbeat.md` (limiares,
  `operating_window`, `max_silence`, `pending_outbox_count`,
  `app_version`), `DEVICE_INVENTORY.md` (estados, `app_version`),
  `device-lifecycle.md` (credenciais/periféricos), `ENVIRONMENTS.md`
  (flavors, dart-define, promoção) e `DOKPLOY_RUNBOOK.md` (§5 rollback de
  backend — fronteira de escopo).
- `git diff --check` no commit; nenhum comando de build exigido — mudança
  exclusivamente documental.

# Desenvolvimento do Jalapão Monitor

## Começar pelo estado real

Leia [AGENTS.md](../AGENTS.md), a issue escolhida e o [baseline do checkout](operations/REPOSITORY_BASELINE.md).
A preparação #16 altera documentação e governança. A reprodução do ambiente é a [#17](https://github.com/rafaloct/jalapao-monitor-v2/issues/17); a arquitetura futura é proposta na #18 e aprovada na #2.

Não usar exemplos históricos de VPS, scripts de captura ou credenciais de campo para preparar um agente.

## Ferramentas

| Componente | Requisito observado | Estado |
| --- | --- | --- |
| Dart | `>=3.7.0 <4.0.0` em pubspec/lock | Mínimo declarado; versão exata a comprovar |
| Flutter | `3.47.7` | Pinada no CI e validada localmente (#52) |
| Java | 17 no build Android | Ambiente a reproduzir |
| Android | SDKs derivados do Flutter; NDK 27.0.12077973 | Bootstrap a validar; não fixar API por suposição |
| Gradle | 8.14 no wrapper properties | Scripts/JAR não versionados no baseline |
| Hub | Next.js 14.2.3 / React 18 / TS5 | Scaffold recuperado (#22); `npm ci` reproduzível |

Os mínimos acima não são uma combinação já testada. Não atualizar dependências para a versão mais recente sem escopo próprio.

## Baseline inicial sem backend

Em checkout/worktree isolado, registrar o SHA e as versões das ferramentas. Para a #17:

```bash
flutter --version
dart --version
flutter pub get
flutter analyze
flutter test test/models
```

Existem 35 declarações de teste de modelos. Registrar a quantidade realmente executada, comandos, exit codes e falhas. A execução ainda não está comprovada por este guia.
A #17 só pode escrever `docs/evidence/BASELINE_EXECUTION.md`; não alterar código ou manifests para esconder falhas.

## Configuração e integração

A URL do PocketBase é definida por `PB_URL` em `lib/config/app_config.dart`. O default de código no baseline é loopback HTTP, e regras de rede Android/documentação histórica divergem. Usar uma URL explícita de ambiente sintético e preparar o encaminhamento de rede apropriado antes de executar app ou integração.

Para builds por ambiente (staging/produção), use `--dart-define-from-file` com `env/<ambiente>.local.json` — ver [operations/ENVIRONMENTS.md](operations/ENVIRONMENTS.md). Nenhuma credencial entra no build (modelo da #24).

Os cenários em `integration_test/` abrem o app/Hive e podem iniciar sincronização. Eles não são o comando padrão de setup: primeiro é necessário isolar armazenamento, backend, dados e assertions em tarefa autorizada. Os scripts `run_baseline_only.ps1` e `capture_screens.ps1` também contêm configuração específica de máquina e não são bootstrap portátil.

`pumpAndSettle` pode conflitar com timers de sync. Novos cenários devem esperar condições observáveis e usar limites de tempo; ausência de exceção ou screenshot não substitui assertion funcional.

## E2E sem device físico (issue #49)

A baseline roda contra um PocketBase efêmero com o schema real exportado de
produção (`ops/pocketbase/pb_migrations/`) — zero toque no backend real e sem
tablet:

```bash
# 1) baixar o binário pinado do PB (0.36.2)
curl -sLO https://github.com/pocketbase/pocketbase/releases/download/v0.36.2/pocketbase_0.36.2_linux_amd64.zip
unzip -q pocketbase_0.36.2_linux_amd64.zip -d /tmp/pb-bin

# 2) senha efêmera do gestor sintético LOCAL (só este PB descartável;
#    nunca a senha de staging, que vive no secret E2E_MANAGER_PASSWORD)
export E2E_MANAGER_PASSWORD="$(openssl rand -hex 18)"

# 3) subir o backend efêmero (schema + dados sintéticos)
PB_BIN=/tmp/pb-bin/pocketbase ./ops/pocketbase/seed_ci.sh

# 4) zerar o estado do app no emulador (Hive/secure-storage persistem entre runs)
adb -s emulator-5554 uninstall br.gov.to.jalapao.jalapao_monitor.staging

# 5) rodar a walkthrough num emulador/AVD local
flutter test integration_test/baseline_operational_walkthrough_test.dart \
  -d emulator-5554 --flavor staging \
  --dart-define=PB_URL=http://10.0.2.2:8090 \
  --dart-define=TEST_GESTOR_EMAIL=gestor-e2e@example.invalid \
  --dart-define=TEST_GESTOR_PASSWORD="$E2E_MANAGER_PASSWORD"
```

No CI, o job `ci/e2e-testlab` roda a walkthrough contra o PocketBase de
staging e lê a senha da conta sintética do secret `E2E_MANAGER_PASSWORD`
(Settings → Secrets and variables → Actions); sem o secret, o job falha
cedo com mensagem explícita — não há fallback literal. Localmente vale o
inverso: gere um valor efêmero como acima e nunca reuse a senha de staging
no PB local (nem um valor local em staging). Ver
[security/CREDENTIAL_TRANSITION.md](security/CREDENTIAL_TRANSITION.md) §6.

## Teste exploratório com IA (Firebase App Testing)

Para smoke exploratório (agente Gemini navega o APK sozinho em device de nuvem):

0. Pré-requisito — PB de staging no ar:
   `curl -sf https://pb-jalapao-staging.ipexdesenvolvimento.cloud/api/health`.
   Se a instância não estiver provisionada, os testes falham sem locais — o
   mapa canônico é `docs/operations/ENVIRONMENTS.md` §1.1 (staging no
   Dokploy, domínio `*.ipexdesenvolvimento.cloud`; `*.neruds.org` é a
   implantação anterior, #46).
1. Build do APK de staging pelo arquivo de ambiente — contrato da
   `docs/operations/ENVIRONMENTS.md` (o example já aponta
   `pb-jalapao-staging.ipexdesenvolvimento.cloud`):
   `cp env/staging.example.json env/staging.local.json`
   `flutter build apk --flavor staging --dart-define-from-file=env/staging.local.json`
   → artefato: `build/app/outputs/flutter-apk/app-staging-release.apk`
2. Substitua o placeholder da senha numa cópia local **fora do repo** (o
   `app_test_cases.yaml` versionado não contém a senha, só
   `${E2E_MANAGER_PASSWORD}`):
   `mkdir -p /tmp/jalapao-firebase-tests && E2E_MANAGER_PASSWORD='<valor atual de staging>' python3 -c 'import os,string,sys; sys.stdout.write(string.Template(sys.stdin.read()).substitute(E2E_MANAGER_PASSWORD=os.environ["E2E_MANAGER_PASSWORD"]))' < ops/firebase/app_test_cases.yaml > /tmp/jalapao-firebase-tests/app_test_cases.yaml`
   Nunca commite a cópia substituída.
3. Upload + execução dos test cases de `/tmp/jalapao-firebase-tests/` num **tablet** de nuvem
   (o app é desenhado para tablet e força landscape; MediumTablet cobre API 26–35):
   `firebase apptesting:execute build/app/outputs/flutter-apk/app-staging-release.apk --app <staging-app-id> --test-dir /tmp/jalapao-firebase-tests --test-devices "model=MediumTablet.arm,version=35,locale=pt_BR,orientation=landscape" --test-non-blocking`
   (`--app` é o app id **staging** do Firebase; `locale` usa underscore —
   `pt_BR`, não `pt-BR`. Sem `<apk>` o comando reusa o último release do
   App Distribution; ajuste `--test-dir` para a cópia substituída do passo 2.)
4. Resultados: console Firebase → App Distribution → release → aba de testes.
   `appdistribution:distribute` sozinho só distribui para testers humanos e
   **não** executa os casos de `ops/firebase/app_test_cases.yaml` — sintéticos,
   nunca apontar o agente ou APK de teste para produção.

## Build Android

Os arquivos Gradle e o manifest principal estão presentes, mas os scripts/JAR do wrapper não estão versionados. A #17 deve verificar como o ambiente Flutter prepara esse bootstrap; não declarar o build aprovado sem executá-lo.

O bloco release atual usa configuração de assinatura debug. Um APK técnico gerado assim não é uma release de distribuição. Configurar assinatura, instalar em tablet de campo e publicar exigem tarefa e autorização específicas.

Existem flavors `staging`/`production` (#39): staging instala como pacote `.staging` com estado isolado. Com flavors declarados, **`flutter run`/`flutter build` exigem `--flavor`** — o comando sem flavor falha. Build por ambiente via `--flavor` + `--dart-define-from-file` — ver [operations/ENVIRONMENTS.md](operations/ENVIRONMENTS.md).

## Hub

O scaffold foi recuperado na [#22](https://github.com/rafaloct/jalapao-monitor-v2/issues/22) — `npm ci`, `npm run lint` e `npm run build` são reproduzíveis (proveniência em `docs/evidence/HUB_SCAFFOLD_PROVENANCE.md`):

```bash
cd hub && cp .env.example .env.local && npm ci && npm run dev
```

Separar variáveis públicas de credenciais. Nunca usar uma variável `NEXT_PUBLIC_*` para senha ou token secreto, pois ela pertence à configuração entregue ao cliente. `NEXT_PUBLIC_PB_URL` carrega somente a URL pública do backend.

## Backend

O schema está descrito em [POCKETBASE_SCHEMA.md](POCKETBASE_SCHEMA.md), mas o checkout não contém provisionamento/migrations suficientes para reproduzir ou atestar o serviço existente.

Nenhum guia local autoriza alterar regras de collection, usar superuser em cliente, consultar dados de campo ou fazer deploy. A matriz da #19 está aprovada (ata na #13, 2026-10-06) — implementações de API devem segui-la.

O fallback literal de PIN de `lib/services/auth_service.dart` está em remoção na [#24](https://github.com/rafaloct/jalapao-monitor-v2/issues/24) (PR #38 — **pendente de merge**; a transição/rotação está documentada em `docs/security/CREDENTIAL_TRANSITION.md` naquela branch). Enquanto o PR #38 não integra, builds a partir da main ainda contêm o fallback de PIN — não tratar o modelo credential-free como vigente antes disso.

## Paths técnicos reais

| Área | Caminhos |
| --- | --- |
| Entrada do app | `lib/main.dart` |
| Modelos | `lib/models/place.dart`, `place_visit.dart`, `reservation.dart`, `visit.dart` |
| Estado e sync | `lib/providers/`, `lib/services/sync_service.dart` |
| Autenticação | `lib/services/auth_service.dart`, `lib/screens/gestor_login_screen.dart` |
| Hub | `hub/src/app/page.tsx`, `hub/src/components/PlacesTab.tsx`, `hub/src/lib/` |

Para datas, leia [TIMEZONE_POLICY.md](TIMEZONE_POLICY.md) e use `hub/src/lib/tz.ts`. Preserve UTC no armazenamento, exibição em `America/Sao_Paulo`, `pb.autoCancellation(false)` e compatibilidade entre `visits`, `place_visits` e `reservations`.

## Entrega

Seguir o [protocolo de coordenação](operations/AGENT_COORDINATION.md) e o [plano de CI](operations/CI_PLAN.md).
A issue é a especificação da tarefa, o PR é a entrega revisável e as evidências demonstram o resultado. Merge e produção não são autorizados pelo comando de build nem pelo label ready.

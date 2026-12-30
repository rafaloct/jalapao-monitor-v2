# E2E da cadeia de uso — tablet → sync → PocketBase → Hub

Roteiro e harness para testar a cadeia inteira **sem produção**:

```
Tablet (Flutter + Hive, flavor e2e) ──cabo USB/adb reverse──▶ PocketBase LOCAL ◀── Hub local
         offline-first, outbox, sync ≤30 s                    127.0.0.1:8090       127.0.0.1:3101
```

Ferramentas em [`tooling/e2e-chain/`](../../tooling/e2e-chain/) e
[`hub/e2e/`](../../hub/e2e/). Este documento não autoriza uso de tablet de
campo, PocketBase de produção nem deploy (AGENTS.md); tablet físico exige
autorização própria do mantenedor.

## 1. Por que um harness novo

Os testes antigos em `integration_test/` abrem o app e iniciam o sync contra o
`PB_URL` do build, sem isolar Hive nem rede (CLAUDE.md, "Testes históricos").
O mock do Hub (`hub/e2e/mock-pb.mjs`) ignora filtros e regras de API, então
não pega erro de filtro por dia BRT, de `status != "removido"` ou de regra de
leitura pública. Aqui os três elos usam o **schema real**
(`ops/pocketbase/pb_migrations`) num PocketBase **descartável**.

## 2. Garantias de isolamento

| Risco | Proteção |
|---|---|
| Escrever em produção | PB só escuta em `127.0.0.1`; `seed.mjs` e `check.mjs` recusam host que não seja loopback; o Playwright confere o host em `beforeAll`. |
| Versão divergente do PB | `pb-local.sh` lê a versão de `ops/dokploy/pocketbase.Dockerfile` (hoje **0.40.6**), baixa o binário oficial do GitHub Releases e confere o SHA-256 contra o `checksums.txt` do release. |
| Dados reais | Só os de `tooling/e2e-chain/fixtures.mjs`: nomes "Sintético/Sintética", ids `e2e…`, contas no domínio reservado `.invalid`. |
| Misturar estado com o app de campo no mesmo tablet | Flavor Android `e2e` → pacote `br.gov.to.jalapao.jalapao_monitor.e2e` (Hive, secure storage e outbox próprios; nome "Jalapão E2E" na gaveta). `tablet.sh` só instala, limpa e abre esse pacote. |
| App e2e chamar serviço de produção por default do código | `app-e2e.json` sobrescreve **todos** os endpoints de build: `PB_URL` local, `PAY_API_URL` numa porta sem servidor (o código usa a produção como default e degrada para offline quando não alcança), `HUB_PUBLIC_URL` local (QR da fila). |
| Hub de teste lendo outro PB | `NEXT_PUBLIC_PB_URL` é de build: `run-cadeia.sh` sempre rebuilda apontando para `127.0.0.1:8090`. |

### 2.1 Proposta de isolamento do app (mudança no Android)

Foi **adicionado** um terceiro flavor `e2e` em `android/app/build.gradle.kts`
(`applicationIdSuffix = ".e2e"`), com `src/e2e/AndroidManifest.xml`
(rótulo "Jalapão E2E" + cleartext só para `127.0.0.1`/`localhost`). Os flavors
`production` e `staging` **não mudam**: mesmo `applicationId`, manifest e
config de rede. Alternativas avaliadas:

- **Reusar o flavor `staging`**: compartilharia Hive/outbox com o app de
  staging no tablet; um registro de teste poderia subir para o PB de staging.
- **Só `--dart-define=PB_URL`** no pacote de produção: instalar sobre o app
  de campo herdaria (e depois apagaria) visitas, outbox e sessão reais.
  Descartado.
- **Usuário Android secundário/perfil de trabalho**: isola, mas exige
  configuração por tablet e não funciona com MDM em modo quiosque.

Observação: o Dart (`dart:io`) não aplica o `network_security_config` do
Android; o arquivo do flavor serve de documentação e para plugins nativos.

## 3. Componentes

| Arquivo | Função |
|---|---|
| `tooling/e2e-chain/pb-local.sh` | `up <cenário>` apaga, migra, cria superuser sintético, sobe e semeia; `seed`, `pausar`/`retomar` (servidor fora do ar sem perder dados), `status`, `down`. |
| `tooling/e2e-chain/seed.mjs` | Cenários `base`, `tablet`, `situacao` (horários relativos a "agora", gravados em UTC). |
| `tooling/e2e-chain/fixtures.mjs` | Ids, nomes e contas sintéticas — fonte única para seed, check e Playwright. Senha do gestor via env `E2E_MANAGER_PASSWORD` (efêmera local), nunca literal. |
| `tooling/e2e-chain/check.mjs` | Retrato do PB (somente leitura): `resumo`, `registros` (horários em BRT), `eventos` (auditoria), `json`. |
| `tooling/e2e-chain/tablet.sh` | `build`, `instalar`, `conectar` (adb reverse), `rede-off`/`rede-on`, `abrir`, `limpar`, `hora`, `estado`. |
| `tooling/e2e-chain/app-e2e.json` | `--dart-define-from-file` do APK e2e (sem segredos). |
| `hub/e2e/run-cadeia.sh` | Sobe o PB local com `situacao`, builda e sobe o Hub, roda `cadeia.spec.ts`. `--servir` só serve o Hub (conferência manual). |
| `hub/e2e/cadeia.spec.ts` | Linhas H-* da matriz, automatizadas. |

Pré-requisitos: Node ≥ 18, `curl`, `unzip`, `bash`; para o tablet, Flutter
(versão do AGENTS.md), Android platform-tools (`adb`) e cabo USB com
depuração habilitada no tablet de teste.

## 4. Passo a passo

### 4.1 Só o Hub (automático, sem tablet)

```bash
cd hub
npx playwright install chromium     # uma vez por máquina
bash e2e/run-cadeia.sh              # PB local + seed "situacao" + build + Playwright
```

A suíte do mock (`npm run e2e`) continua separada: o `playwright.config.ts`
só inclui `cadeia.spec.ts` com `E2E_CHAIN=1` (definido pelo `run-cadeia.sh`).
A senha do gestor sintético local é efêmera: o `run-cadeia.sh` gera um valor
e o exporta (`E2E_MANAGER_PASSWORD`) para seed e Playwright usarem o mesmo;
exporte antes só se quiser um valor conhecido. Nunca use aqui a senha de
staging (secret `E2E_MANAGER_PASSWORD` do CI) — ver
`docs/security/CREDENTIAL_TRANSITION.md` §6.

### 4.2 Cadeia completa com tablet físico

```bash
# 1. PB local com atrativos e contas sintéticas (ou "tablet" para F-05/C-04)
tooling/e2e-chain/pb-local.sh up base

# 2. APK do flavor e2e e instalação (só o pacote .e2e)
tooling/e2e-chain/tablet.sh build
tooling/e2e-chain/tablet.sh dispositivos
tooling/e2e-chain/tablet.sh instalar <serial>

# 3. Cabo: o 127.0.0.1:8090 do tablet passa a ser o PB desta máquina
tooling/e2e-chain/tablet.sh conectar <serial>
tooling/e2e-chain/tablet.sh abrir <serial>

# 4. Hub local para conferir as telas (outro terminal)
(cd hub && bash e2e/run-cadeia.sh --servir)    # http://127.0.0.1:3101

# 5. A cada passo da matriz: conferir o PB
node tooling/e2e-chain/check.mjs               # resumo
node tooling/e2e-chain/check.mjs registros     # horários em BRT
```

O `adb reverse` some ao desconectar o cabo ou reiniciar o `adb`: rode
`tablet.sh conectar` de novo. Com dois tablets, cada um precisa do próprio
`conectar <serial>`; os dois chegam ao mesmo PB local (roteiro M-01).

No app: selecionar o local em **SELECIONAR LOCAL DE MONITORAMENTO** (os
atrativos sintéticos chegam pelo sync de `places` em até 60 s). A conta
`gestor-e2e@example.invalid` (papel `coordenador`; senha efêmera impressa
pelo `pb-local.sh up`/`seed` quando `E2E_MANAGER_PASSWORD` não está
exportada — vale só neste PB local) serve para as telas de Gestor.

Ao terminar: `tablet.sh limpar <serial>` (opcional) e `pb-local.sh down`.

## 5. Tempos de referência

| Evento | Prazo |
|---|---|
| Upload da outbox | ciclo de 30 s (`sync_service`), mais o backoff após falhas |
| Download de grupos de outros tablets (`pullPeers`) | 20 s |
| Download de `places` | 60 s |
| Hub público (`/atrativos`, `/fila`) | polling 15–30 s, ou ao voltar para a aba |
| Telão `/tv` | realtime do PB; polling se o SSE falhar |

"Esperado no PB" significa: depois de no máximo **45 s** (um ciclo de sync
mais margem) com o caminho de rede ativo.

## 6. Matriz de cenários

Legenda dos elos: **T** = tela do tablet; **PB** = `check.mjs` (ou
`registros`/`eventos`); **H** = Hub. A coluna "Auto" indica cobertura no
`cadeia.spec.ts` (o tablet é sempre manual).

### F — Fervedouro (DashboardScreen) · `Fervedouro A Sintético` · cenário `base`

| Id | Passo | T esperado | PB esperado | H esperado | Auto |
|---|---|---|---|---|---|
| F-01 | **NOVO GRUPO** → 4 pessoas → **CONFIRMAR FILA** | Grupo `G-###` na fila; ticket/QR com o código | `fila 1g/4p`; em `registros`, `visits` com `queue_token` (24 caracteres) | `/api/atrativos/situacao`: `movimentado`, `queueGroups=1`, `queuePax=4`; `/atrativos/<id>`: "Na fila 1 grupo"; `/tv`: linha "Movimentado"; `/fila` por código: posição 1 | parcial (H-1/H-2 com dados semeados) |
| F-02 | No grupo: **ENTRAR NO FERVEDOURO** → **ENTRAR NA ÁGUA** | Grupo na seção ÁGUA, ocupação 4/10 | `água 1g/4p`, `fila 0`; `place_visits` com o **mesmo id**, `visiting`, `no local 4/10` | "Na água agora 4 banhistas" (**nunca 8**: espelho conta 1×); situação `livre` (4/10 < 50 %, sem fila); `/fila/<token>`: "na água" (`visiting`) | sim (espelho, H-1/H-2) |
| F-03 | Saída do grupo da água | Ocupação 0/10 | `concluído 1`; `exit_time` preenchido; `place_visits` `exited` | Água 0; `livre` por até 90 min (movimento recente), depois `sem_registro` | sim (G-003 concluído não conta) |
| F-04 | Novo grupo na fila → remover da fila | Some da fila | `removido 1` com `exit_time` (não é apagado no servidor) | Fila não conta o removido; `/fila` por código do removido ≠ `queued` | sim (G-005) |
| F-05 | Cenário **`tablet`**: abrir o Fervedouro A → aviso "2 grupos (5 pessoas) abertos desde dias anteriores" → **ENCERRAR COMO ESTIMADO** → **ENCERRAR** | Aviso some | `eventos`: 1 `queue_removal` (G-090, 3→0) e 1 `occupancy_recount` (G-091, 2→0), ambos `saida_nao_registrada`, `operador`; G-090 `removido`; G-091 `concluido` com saída = entrada + ciclo, limitada ao fim do dia BRT de ontem | Nada muda em "hoje" (grupos de ontem); evento é imutável: `PATCH`/`DELETE` sem superuser → **403** (conferido no PB 0.40.6 local) | não (tablet) |
| F-06 | Fila esquecida no mesmo dia (grupo na fila há > 3 h) | — | `fila 1g` | Fora da fila pública e da situação (`sem_registro` se nada mais houver); telão avisa "1 grupo na fila há mais de 3 h" | sim (Fervedouro B, H-1/H-3) |

### C — Contador (CounterScreen) · `Cachoeira A Sintética` (cap. 20)

| Id | Passo | T esperado | PB esperado | H esperado | Auto |
|---|---|---|---|---|---|
| C-01 | Pessoas no grupo = 3 → **ENTROU** | No local 3/20 | `no local 3/20`; `place_visits` `visiting` | `livre`, ocupação 3; painel `/`: barra "Cachoeira A Sintética: 15% da capacidade" | sim (dados semeados) |
| C-02 | **SAIU** do grupo | 0/20 | `saídas 1`, `exit_time` | Ocupação 0 | sim |
| C-03 | ENTROU até 20 pessoas (`Cachoeira B` tem cap. 10) | Indicador lotado | `no local 10/10` | `lotado` na página, telão (com ponto piscando) e painel 100 % | sim (Cachoeira B) |
| C-04 | Cenário **`tablet`**: aviso de grupo aberto desde ontem (G-092, 5 pessoas) → **ENCERRAR** | "1 grupo(s) encerrado(s) como estimado." | G-092 `exited` com saída estimada; `eventos`: `occupancy_recount` 5→0 | Não afeta "hoje" | não |
| C-05 | Registros → **REMOVER** um grupo | "G-### removido das contagens." | Registro tratado conforme o app (conferir em `registros`) e evento de ajuste | Ocupação recalculada | não |

### R — Reservas (PlaceReservationScreen) · `Pousada Sintética` (cap. 30) e `Restaurante Sintético` (cap. 40)

| Id | Passo | T esperado | PB esperado | H esperado | Auto |
|---|---|---|---|---|---|
| R-01 | **NOVA RESERVA** 2 pessoas, daqui a 2 h → **CONFIRMAR RESERVA** | Na lista "agendadas" | `reserva 1`, `scheduled_time` em UTC (= horário BRT digitado + 3 h) | Painel `/`: Pousada 0 % (reserva futura **não** ocupa) | sim (reserva futura semeada) |
| R-02 | Check-in da reserva | Grupo no local | `no_local 1g/2p`, `arrival_time` | Painel: Pousada 7 % (2/30); pousada/restaurante **não** aparecem em `/atrativos` | sim (Pousada 13 % = 4/30; ausência pública) |
| R-03 | Check-out → **SAÍDA + RECIBO** (cortesia) ou **COBRAR E SAIR** | Recibo; com cobrança via pay-api: "Pay-api offline — registre como dinheiro/PIX manual." (esperado: o build e2e não alcança pay-api) | `concluída 1`, `exit_time`; `is_estimated=false` | Ocupação 0 | sim (concluída não ocupa) |
| R-04 | Restaurante: **ENTRADA RÁPIDA** 6 pessoas → **REGISTRAR ENTRADA** | No local | `no_local 1g/6p` sem `scheduled_time` | Painel: Restaurante 15 % | sim |
| R-05 | Cancelar uma reserva | Some das agendadas | `cancelada 1` | Não ocupa nem conta movimento | não |

### N — Rede e retomada do sync

| Id | Passo | T esperado | PB esperado | H esperado | Auto |
|---|---|---|---|---|---|
| N-01 | `tablet.sh rede-off`; registrar F-01 e C-01 | App segue funcionando (offline-first); contador de falhas de sync sobe | **Inalterado** (nada chega) | Inalterado | não |
| N-02 | Manter sem rede > 5 min | Banner de sync crítico aparece só após 5 min de erro contínuo | Inalterado | Inalterado | não |
| N-03 | `tablet.sh rede-on` | Banner some; pendências zeram | Em ≤ 45 s (+ backoff) os registros chegam **uma vez cada** (conferir ids em `registros`, sem duplicata) | Situação atualiza no próximo polling | não |
| N-04 | Com `rede-off`, registrar um grupo, `adb shell am force-stop br.gov.to.jalapao.jalapao_monitor.e2e`, reabrir (`tablet.sh abrir`), `rede-on` | Grupo continua na tela após reabrir (Hive) | Registro chega após `rede-on` (outbox persistida) | Reflete | não |
| N-05 | `pb-local.sh pausar` (servidor fora) → `retomar` | Igual a N-01/N-03 | Dados preservados | API `503`, página "Situação temporariamente indisponível" (nunca zeros/404); telão "Sem conexão com o servidor"; ao retomar, mesma situação | sim (H-5, exceto telão) |
| M-01 | Dois tablets `conectar`ados, mesmo fervedouro: um cria grupo, o outro observa | Grupo aparece no segundo em ≤ 20 s (`pullPeers`) | Um único registro | Conta 1× | não — limitação a validar (AGENTS.md) |

### D — Virada do dia em BRT

| Id | Passo | T esperado | PB esperado | H esperado | Auto |
|---|---|---|---|---|---|
| D-01 | Seed `situacao`: grupo "no local" desde ontem 23:30 BRT na Cachoeira C (= **02:30 UTC de hoje**) | — | `registros` mostra 13/12 23:30 BRT (ou a data de ontem) | Cachoeira C: ocupação 0, `sem_registro`. Um filtro por meia-noite UTC contaria 2 | sim (H-1/H-3) |
| D-02 | Cenário `tablet` (grupos de ontem, meio-dia/16 h BRT) | Aviso de grupos de dia anterior (F-05/C-04) | — | Fora de "hoje" | não |
| D-03 | Opcional, tablet **dedicado a teste**: registrar grupo às 23:50 BRT e observar após 00:00 | Grupo passa a "aberto desde um dia anterior" | `arrival_time` 02:50 UTC | Some de "hoje" à 00:00 BRT (03:00 UTC), não à 00:00 UTC | não |

D-03 depende do relógio real. Alterar o relógio do tablet (Configurações →
desativar data/hora automáticas) muda o aparelho inteiro, inclusive o app de
campo: só em tablet dedicado, restaurando a hora automática no fim.
`tablet.sh hora` compara o relógio do tablet com o BRT da máquina.

### H — Hub sobre o cenário `situacao` (automático, `cadeia.spec.ts`)

| Id | Tela | Esperado |
|---|---|---|
| H-1 | `/api/atrativos/situacao` | Fervedouro A `movimentado` 4 na água / fila 2 grupos (5 pessoas); Fervedouro B `sem_registro` com fila 0 (esquecida); Cachoeira A `livre` 4/20; B `lotado` 10/10; C `sem_registro` 0 (D-01); pousada e restaurante ausentes |
| H-2 | `/atrativos`, `/atrativos/<id>`, `/fila/<token>`, `/api/fila/posicao` | Selos iguais à H-1; "Na água agora 4 banhistas", "Na fila 2 grupos", "5 pessoas aguardando"; QR do G-002 = posição 1, "Grupo G-002"; G-006 = posição 2 com 1 grupo/3 pessoas à frente; G-005 removido fora da fila |
| H-3 | `/tv?layout=quadro` (1920×1080) | Mesmos níveis por linha; Cachoeira C nunca "livre"; Fervedouro B nunca "movimentado" |
| H-4 | `/` (painel do coordenador) | Barras: Fervedouro A 40 %, Cachoeira A 20 %, Cachoeira B 100 %, Pousada 13 %, Restaurante 15 % |
| H-5 | PB fora e de volta | `503` + "Situação temporariamente indisponível"; ao retomar, H-1 de novo |

Os testes pulam sozinhos entre 00:00 e 01:30 BRT: o cenário usa registros de
até 80 min atrás, que cruzariam a virada do dia.

## 7. Limitações conhecidas

- A parte tablet é **manual** (passo + conferência por `check.mjs`). Automação
  em dispositivo (integration_test contra este PB) fica para tarefa própria.
- Pagamentos (pay-api) ficam fora: o build e2e aponta para porta sem servidor.
- `check.mjs resumo` mostra o PB cru (todos os dias); "hoje" em BRT é o que o
  Hub calcula. Use `registros` para ver as datas.
- Divergência observada no código (não corrigida aqui): a posição na fila por
  QR (`/api/fila/posicao`) não exclui grupos esquecidos (> 3 h), enquanto a
  situação pública e o telão excluem. Com um esquecido à frente, o turista vê
  posição maior que a fila pública. Registrar em issue antes de alterar.

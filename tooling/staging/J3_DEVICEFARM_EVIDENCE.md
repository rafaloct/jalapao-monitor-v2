# J-3 — Evidência visual app↔PB staging (AWS Device Farm)

Evidência do app Flutter (`br.gov.to.jalapao.jalapao_monitor.staging`) rodando
em dispositivo físico real contra `https://pb-jalapao-staging.ipexdesenvolvimento.cloud`
com dados migrados, conforme decisão do usuário na fila (Device Farm — **sem**
AVD/emulador local).

## Configuração

| Item | Valor |
|---|---|
| Projeto DF | `e2e-agents` — `arn:aws:devicefarm:us-west-2:634781127625:project:185c3d85-a571-4de0-b3d0-5ea33b4606cf` |
| Device | Google Pixel 8 Pro, Android 14 (pool `j3-pixel8pro-1dev`, 1 device/run) |
| APK | `app-staging-debug.apk` arm64-v8a (recompilado — o x86_64 do ciclo anterior não instalaria em ARM) |
| `PB_URL` embutida | `https://pb-jalapao-staging.ipexdesenvolvimento.cloud` (verificada no `kernel_blob.bin`) |
| Tipo de teste | `BUILTIN_FUZZ` (a API atual não expõe mais `BUILTIN_EXPLORER`; o fuzz é o explorador automático equivalente) |
| Driver | `tooling/staging/devicefarm_explorer.sh` |

## Runs

### Run 1 — `b34a9d41` (800 eventos, throttle 400ms)

`arn:aws:devicefarm:us-west-2:634781127625:run:185c3d85-a571-4de0-b3d0-5ea33b4606cf/b34a9d41-4dc7-46cd-bd26-fab28d4612d9` — **PASSED**, 1.73 device-min.

App instalou, abriu e renderizou o onboarding; o monkey não passou de
"SALVAR E INICIAR" (botão coberto pelo teclado em landscape). TCP dump mostra
HTTPS para os IPs Cloudflare do PB staging. Artefatos: `j3-run-b34a9d41/`.

### Run 2 — `c1f92239` (2500 eventos, throttle 300ms)

`arn:aws:devicefarm:us-west-2:634781127625:run:185c3d85-a571-4de0-b3d0-5ea33b4606cf/c1f92239-ba45-41b7-9851-d3a304ae41c3` — **PASSED**, 3.87 device-min.

O explorer completou o onboarding (tablet `w,x.`) e navegou fundo pelo app:

| Shot | O que prova |
|---|---|
| `shots/03-seletor-4-locais-migrados.png` | **Lista de atrativos = dados reais migrados** — Cachoeira do formiga, Fervedouro Beija Flor, Buritis e Macaúbas (os 4 `status=active` do staging) |
| `shots/04-dashboard-fervedouro-beija-flor.png` | Roteamento por tipo — Beija Flor abriu o DashboardScreen de fervedouro; chip "4 locais · 1 ativos" confirma sync-down |
| `shots/05-dialog-chegada-de-grupo.png` | Fluxo de check-in — diálogo "CHEGADA DE GRUPO / Quantas Pessoas?" |
| `shots/06-entrada-registrada-1-visitante.png` | **Check-in registrado no app** — snackbar "Entrada registrada: 1 visitante" |
| `shots/07-rastreio-registrar-entrada.png` / `shots/08-historico-exportar-csv.png` | Navegação profunda: Rastreio de Visitantes e Histórico com exportar CSV |
| `Video.mp4` | Gravação integral da sessão no device físico |

`staging-traffic.txt`: conexões HTTPS do device aos IPs do PB staging
(`104.21.36.248`, `172.67.201.103`) entre 18:27:56–18:30:56Z — tráfego
contínuo compatível com o timer de sync de 30s.

## Camada de dados — 8/8 PASS (re-executado neste ciclo)

`dart run tooling/staging/app_staging_verify.dart` contra o staging real:

health · sync-down places ativos (4) · `Place.fromJson` em todos os migrados
(5/5) · check-in `place_visits.create` (`e1152fbsyjbimqo`) · round-trip ·
sync offline→online (update pós-fila) · login inválido→400 · auth+gate de
papel NEGA para conta sem papel.

## O que NÃO está provado (limites honestos)

- **Login gestor bem-sucedido**: sem credencial de conta `gestor/coordenador/
  admin` no ambiente — depende de provisionamento humano. O caminho negativo
  (credencial inválida→400 e auth sem papel→gate nega) está provado.
- **Upload do check-in do fuzz ao servidor**: a entrada registrada pelo monkey
  ficou local; nenhum `visits`/`place_visits` com tablet `w,x.` apareceu no
  staging (run encerrou antes de uma janela de sync upload observável). A
  escrita server-side está provada pela camada de dados (8/8), não por este
  run visual.
- Cobertura de fluxos guiados (form de lugar, gestor) fica para o E2E de
  instrumentation — fila J-6.

## Consumo AWS

2 runs × 1 device: 5.6 device-min totais, 5.02 metered (~US$0,85 estimado,
muito abaixo do cap de US$50).

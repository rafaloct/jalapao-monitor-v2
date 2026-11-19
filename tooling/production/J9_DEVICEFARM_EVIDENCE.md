# J-9 — Vídeo + screenshots do app em uso na PRODUÇÃO (AWS Device Farm)

Evidência visual do app Flutter em **flavor production**
(`br.gov.to.jalapao.jalapao_monitor`) rodando em dispositivo físico real
contra `https://pb-jalapao.ipexdesenvolvimento.cloud` com os dados reais de
campo migrados (inventário do J-8: 5 places/4 ativos, 200 place_visits,
127 visits legados, 0 reservations).

## Configuração

| Item | Valor |
|---|---|
| Projeto DF | `e2e-agents` — `arn:aws:devicefarm:us-west-2:634781127625:project:185c3d85-a571-4de0-b3d0-5ea33b4606cf` |
| Device | Google Pixel 8 Pro, Android 14 (pool `j3-pixel8pro-1dev`, 1 device/run) |
| APK | `app-production-debug.apk` arm64-v8a (build do J-8; `PB_URL=https://pb-jalapao.ipexdesenvolvimento.cloud` conferida no `kernel_blob.bin`) |
| Tipo de teste | `BUILTIN_FUZZ` — 2500 eventos, throttle 300ms (a API atual não expõe `BUILTIN_EXPLORER`; o fuzz é o explorador automático equivalente: crawl + screenshots + vídeo, sem credencial) |
| Driver | `tooling/production/devicefarm_explorer_prod.sh` |
| Motivo da escolha | Instrumentation/gestor fora do caminho — a conta gestor sintética segue bloqueada em `#manual` (fila, Bloqueadas); o explorer não exige credencial |

## Run `b263d2ef` — PASSED, 3.46 device-min metered

`arn:aws:devicefarm:us-west-2:634781127625:run:185c3d85-a571-4de0-b3d0-5ea33b4606cf/b263d2ef-82d4-4494-8d01-f1a8695726b6`

O explorer completou o onboarding (tablet `m🥰`), listou os atrativos
reais de produção e navegou fundo pelos fluxos do fervedouro:

| Shot | O que prova |
|---|---|
| `shots/01-onboarding-tablet-id.png` | Onboarding "Configuração do Tablet" — campo ID preenchido pelo monkey (`m🥰`), botão SALVAR E INICIAR |
| `shots/02-seletor-4-locais-prod.png` | **Seletor com os 4 locais ativos de PRODUÇÃO** — Cachoeira do formiga (0/100), Fervedouro Beija Flor, Fervedouro Buritis e Fervedouro Macaúbas (0/10) — sync-down do PB prod |
| `shots/03-dashboard-fervedouro-buritis.png` | Roteamento por tipo — Buritis abriu o DashboardScreen de fervedouro (FILA DE ESPERA 0 grupos / NA ÁGUA 0/10), chip "4 locais" |
| `shots/04-dialog-chegada-de-grupo.png` | Fluxo de check-in — diálogo "CHEGADA DE GRUPO / Quantas Pessoas?" com pax selector e campos opcionais; **CONFIRMAR FILA visível e não acionado** |
| `shots/05-rastreio-registrar-entrada-macaubas.png` | Navegação profunda — "Rastreio de Visitantes" de Macaúbas com "Registrar Entrada" e "Nenhum visitante ativo" |
| `shots/06-nova-reserva-time-picker.png` | Fluxo de reserva — "NOVA RESERVA — Fervedouro Buritis" com time picker Material |
| `Video.mp4` | Gravação integral da sessão no device físico (~3,5 min, 5 MB) |
| `Logcat.logcat` / `tcp-pb-traffic.txt` | Logcat do job + 53 pacotes HTTPS do device para os IPs Cloudflare do domínio `*.ipexdesenvolvimento.cloud` (`172.67.201.103`, `104.21.36.248` — mesmos IPs documentados no J-3) entre 14:45:04–14:48:04Z, consistente com sync-down inicial + timer de sync de 30s |

Entregável em `docs/evidence/app-prod-2026-11-19/` (vídeo + 6 PNGs
curados + run-summary + logcat + tráfego extraído). Artefatos textuais do
job versionados em `tooling/production/devicefarm/j9-run-b263d2ef/`
(monkey log, list-artifacts, logcat, run-summary). Os 86 screenshots brutos
e o TCP dump completo (7 MB) não são versionados — permanecem no console
Device Farm sob o ARN do run.

## Integridade dos dados de produção (checagem pós-run)

O monkey abriu diálogos de check-in/reserva mas **não confirmou nenhum
registro**. Inventário reconsultado via API pública logo após o run:
`place_visits` totalItems=200, `visits`=127, `reservations`=0 — **idêntico
ao baseline do J-8**. Nenhum `tablet_id` `m🥰` ou `arrival_time` de
2026-11-19 apareceu nos registros. Produção intacta.

## O que NÃO está provado (limites honestos)

- **Login gestor**: segue dependente do provisionamento humano da conta
  sintética (#manual, seção Bloqueadas). O crawl não autentica.
- **Escrita ponta a ponta**: nenhum check-in/reserva foi confirmado no
  run; escrita server-side continua provada só pela camada de dados do
  J-8 (8/8 PASS), não por este run visual.
- **Upload do sync**: tráfego ao PB prod observado é majoritariamente
  leitura; sem registro confirmado, não há POST de dados identificável.

## Consumo AWS

1 run × 1 device: 3.72 device-min totais, 3.46 metered (~US$0,59
estimado; cap do projeto US$50 — acumulado J-3+J-6+J-9 ≈ US$3,04).

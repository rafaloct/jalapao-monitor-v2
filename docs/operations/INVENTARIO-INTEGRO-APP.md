# INVENTÁRIO ÍNTEGRO — Jalapão Monitor (anti-compaction)

> **Propósito:** este documento é a visão completa e verificada de tudo que existe no
> sistema. Foi escrito porque as compactações de contexto das sessões de agente
> **suprimem** partes grandes do trabalho acumulado — o agente "lembra" só do que
> fez recentemente e o mantenedor nunca viu várias peças demonstradas.
> Atualizar a cada entrega relevante. Última atualização: 2026-12-09.

---

## 1. As três camadas do sistema

```
Tablet campo (Flutter/Hive, offline-first)
    → sync 30s → PocketBase (staging/prod, UTC)
        → Hub Next.js (coordenação) + Páginas públicas do turista (/fila, /tv)
```

| Componente | URL staging | URL produção |
|---|---|---|
| PocketBase | pb-jalapao-staging.ipexdesenvolvimento.cloud | pb-jalapao.ipexdesenvolvimento.cloud |
| Hub | jalapao-staging.ipexdesenvolvimento.cloud | jalapao.ipexdesenvolvimento.cloud |
| MDM frota | jalapao-mdm.ipexdesenvolvimento.cloud (Headwind) | — |

---

## 2. App Flutter — 13 telas (todas existem e compilam)

| Tela | Papel |
|---|---|
| `dashboard_screen.dart` | Fervedouro: fila → água → concluído; QR da fila na tela quando sem impressora |
| `counter_screen.dart` | Cachoeira/cultural/loja/fazenda: contador entrada/saída, correção de registro (long-press) |
| `place_reservation_screen.dart` | Pousada/restaurante: reservas, check-in/out, walk-in, fechamento diário |
| `menu_comanda_screen.dart` | Comanda de bar/restaurante (menu_items + menu_orders) — **existe, falta cadastro real** |
| `session_selector_screen.dart` | Seleção do local de trabalho (109 locais ativos no staging) |
| `onboarding_screen.dart` | Setup inicial do tablet (ID, pareamento) |
| `gestor_login_screen.dart` / `gestor_screen.dart` | Área do gestor/coordenador |
| `history_screen.dart` | Histórico local de registros |
| `place_form_screen.dart` | Cadastro/edição de atrativo |
| `place_visits_screen.dart` | Ledger de visitas do local |
| `printer_settings_screen.dart` | Configuração de impressora por empreendimento (USB/LAN/Bluetooth) |
| `ticket_verify_screen.dart` | Verificação de ticket por QR |

**Widgets:** entrance_charge_sheet (PAY-8), ephemeral_code_badge, field_status_widgets,
manual_adjustment_dialog, pax_selector, screen_header, ticket_qr_card.

**Serviços-chave:** sync_service (up/down 30s), outbox transacional Hive (SYNC-01),
impressão universal (PRN-01), entrance_charge_service (PAY-8), secure storage (SEC-01).

---

## 3. Hub Next.js — páginas e APIs

### Páginas internas (coordenação)
- `/` dashboard territorial — components: TerritoryOverview, PlacesTab, FervedouroPipeline,
  OccupancyGrid, FlowAnalytics, VisitsLedger, BackupModal, MethodologyFooter
- `/login` auth de gestor (api/auth login/logout)
- `/pagamentos` ledger de pagamentos

### Páginas públicas do turista — **EXISTEM, nunca demonstradas antes de 08/12**
- **`/fila/[token]`** — acompanhamento da fila no celular: posição grande legível ao sol,
  grupos/pessoas à frente, estimativa como faixa (~35–55 min, mediana móvel ciclo local),
  polling 20s, botão "Avisar quando chegar minha vez" (Web Push), zero PII.
  **Demonstrada em 08/12 no emulador** — evidências `docs/evidence/turista-fila-*.png`.
- `/fila` — lookup por código efêmero G-### + atrativo (quando perdeu o link/QR)
- **`/tv`** — painel de fila para TV/monitor no atrativo
- Service worker `hub/public/sw-queue.js` — push "faltam 2 grupos" / "entrou na água" /
  "você é o próximo" (VAPID via `NEXT_PUBLIC_VAPID_PUBLIC_KEY`)

### APIs
- `/api/fila/posicao` — posição sanitizada (token opaco 24 chars ou G-###+atrativo);
  posição = grupos distintos à frente; estimativa = mediana móvel N=10 ciclos entry→exit,
  fallback 21min, faixa ×0.8/×1.25 arredondada 5min. Validada end-to-end em 08/12.
- `/api/fila/locais` — locais com fila ativa
- `/api/payments/{ledger,orders,tickets,oauth-status}` — integração Mercado Pago

---

## 4. O que o loop construiu — 83 tarefas concluídas (FILA-AUTO)

Agrupadas por tema. **Negrito = quase certamente invisível para o mantenedor até hoje.**

### Campo e operação (implementado em código)
- PRN-01 PrinterAdapter universal ESC/POS USB-OTG/LAN-9100/Bluetooth com discovery,
  fallback "sem impressora" não-bloqueante, fila de impressão offline no outbox
- QUEUE-01 fila no celular do turista (§3) — commit 660bea4
- RES-01 loop completo pousada+restaurante: reserva→check-in/out→recibo não-fiscal→
  fechamento diário com conciliação — commit d7eadc9
- APP-DYN-01 dinâmicas reais de campo (lista de espera, prioridade hóspede, timeout
  de permanência) baseadas em docs/research/RELATOS-DINAMICAS-JALAPAO.md
- AUD-3 **códigos efêmeros G-###** substituindo nomes de grupo (LGPD) + ajustes manuais
  auditáveis imutáveis com motivo obrigatório
- AUD-2 tipos praia_fluvial + barreira_controle + **tabela normativa de capacidade
  unificada** (fim da divergência Formiga 25 vs 100)
- FIX-PRINT-01 bug ozzo-validator (required trata 0 como vazio) em print_jobs/receipts
- PAY-1..8 cobrança opt-in de entrada com PIX MP + fallback externo + ticket com selo legal

### Governança, legal e pesquisa (docs/contratos verificados)
- AUD-1 **matriz de normas verificadas em fonte oficial** — Lei 154/2017 Mateiros,
  Dec.131/2019, LC 003/2026 + Dec.099/2026 TTS, IN Naturatins 010/2023, leis municipais
  de Dianópolis/Lizarda/São Félix/Aurora, LGPD — docs/research/NORMAS-VERIFICADAS-JALAPAO.md
- GH-105 threat model estendido e aprovado
- GH-107 política de retenção/minimização PII
- GH-100 dicionário de dados + anonimização para pesquisa
- GH-101 export reproduzível + lineage científico
- GH-97 taxonomia canônica de eventos; GH-98 queue/visit; GH-86 payment/print events
- GH-94 limites operacionais + indicadores ambientais; GH-99 qualidade de dados
- Contratos: daily-close, receipt, printer-adapter, payment-methods-config, folio,
  daily-offers, nearby-attractions, community-clpi-vault, closure-workflow,
  device-lifecycle, device-heartbeat, media-snapshot, monitoring-session,
  public-place-content, queue-notification, synthetic-dataset

### Infraestrutura e frota
- GCP-IAC-01 **IaC GCP completo em Terraform** (Pub/Sub+DLQ, Functions, Firestore PITR,
  KMS, WORM 10a, budget) espelhando o AWS — zero apply, validado
- AWS-IDEM-01 ledger de idempotência DynamoDB na ingestão sombra
- GH-116 **scaffold API v1 FastAPI+PostgreSQL** (gap estrutural futuro)
- GH-110 restore drill pb_data com evidência; GH-111 observabilidade Dokploy;
  GH-112 política OTA/janelas/rollback; GH-108 inventário de dispositivos;
  GH-109 heartbeat + alerta offline da frota
- J-2/J-7 hub deployado staging+produção via Dokploy; J-3/J-6/J-9 **evidências do app
  em devices físicos AWS Device Farm** (vídeo + screenshots)
- MDM Headwind operacional: catálogo, config 6, OTA validado (TAB-01/TAB-02 v2.2.0-beta.1)

### UX
- UI-1 redesign hub (glanceable, estados por regra, evidências Playwright)
- UI-2 redesign app (alvos ≥48dp, uso com luva/sol, paleta terra preservada)

### Specs prontas SEM implementação ainda — **os verdadeiros gaps**
- **OFR-01 Ofertas espontâneas do dia** (place_offer, templates ≤3 toques, projeção em
  /fila + /tv, opt-in WhatsApp LGPD) — spec travada, código não existe
- **FOL-01 Conta unificada pousada+restaurante** (guest_folio, subfolios, settlement,
  página /conta/\<token\>) — spec pronta, código não existe
- ~~PROX-01 Atrativos próximos~~ **IMPLEMENTADO no hub 09/12** (endpoint
  `/api/fila/regiao` + bloco "Na região agora"/"Para onde agora" em `/fila/[token]`,
  14 testes P1–P10 verdes, matriz expandida 35 segmentos + tabela de clusters).
  **Falta:** metade app tablet (§5.4 `nearbyPlaces` offline no Hive) e faixa no `/tv` (§5.3)
- Menu/comanda: tela existe e está wireada, mas **só 6 itens genéricos seedados**;
  bares/lojinhas sem dados públicos — cadastro manual é o caminho
- `/conta/<token>` e `/api/fila/regiao` — páginas/rotas ainda inexistentes (parte de FOL/PROX)

---

## 5. Visão do turista — estado real em 08/12

| Peça | Estado |
|---|---|
| Página `/fila/[token]` | ✅ implementada, deployada e **validada end-to-end** (token sintético no staging resolvendo posição 3, 2 grupos à frente, ~35–55min) |
| Token opaco no check-in | ✅ implementado (QUEUE-01); QR impresso no ticket quando há impressora |
| QR na tela do tablet sem impressora | ✅ implementado 07/12 (GAP-4) — auto-exibe após check-in, long-press reexibe |
| Push notifications | ✅ implementado (sw-queue.js + VAPID) — **nunca testado com push real**; depende de chave VAPID configurada no ambiente do hub |
| Lookup por código `/fila` | ✅ implementado — não demonstrado |
| Painel TV `/tv` | ✅ implementado — **nunca demonstrado em tela alguma** |
| Ofertas/proximidades na página | ❌ spec apenas (OFR-01/PROX-01) |

### Lacuna operacional conhecida da demo
O token só é emitido no fluxo **fervedouro** (visits legado). Counter/reservas não
emitem queue_token — coerente, pois não têm fila, mas o turista desses atrativos não
tem nada para acompanhar (é o esperado: não há espera).

---

## 6. Anti-compaction: como manter este inventário vivo

1. Toda entrega relevante atualiza a tabela da sua seção (uma linha basta)
2. Novas specs entram em §4 "specs sem implementação" e saem quando implementadas
3. Demonstrações novas (screenshot/vídeo) registram a data — "existe" ≠ "foi visto"
4. Este arquivo é referenciado no handoff do ai-memory a cada sessão

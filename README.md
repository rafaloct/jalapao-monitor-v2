<div align="center">

# 🌵 Jalapão Monitor

**Fila visível, capacidade respeitada e operação que funciona sem internet —
para os atrativos naturais e comunitários do Jalapão (Tocantins, Brasil).**

Um atrativo com fila. Outro, perto, esperando visita.
O Jalapão Monitor conta quem chega, mostra onde há espaço e distribui a demanda —
sem tirar do operador local o comando da operação.

[![CI](https://github.com/rafaloct/jalapao-monitor-v2/actions/workflows/ci.yml/badge.svg)](https://github.com/rafaloct/jalapao-monitor-v2/actions/workflows/ci.yml)
[![Apresentação](https://img.shields.io/badge/apresentação-triovia.org%2Fjalapao-9C4A1E)](https://triovia.org/jalapao/apresentacao/)
[![App web](https://img.shields.io/badge/app_web-triovia.org%2Fapp-9C4A1E)](https://triovia.org/app/)
[![Estado e retomada](https://img.shields.io/badge/estado_e_retomada-docs-2E7D32)](docs/operations/ESTADO_E_RETOMADA.md)

</div>

> **Estágio honesto (dez/2026):** produto construído e em preparação de piloto pago.
> Ainda **não** opera comercialmente na região, não tem cliente contratado nem receita
> declarados. O que está provado, o que é sintético e o que espera gate humano está em
> [Estado e retomada](docs/operations/ESTADO_E_RETOMADA.md) — leia antes de afirmar qualquer coisa.

---

## O problema

Nos fervedouros e cachoeiras mais conhecidos, os grupos chegam ao mesmo tempo:
fila imprevisível na beira da água, capacidade estourada no papel e atrativo vizinho
com vaga invisível para quem espera. A operação em papel (reserva, comanda, caixa,
fila) gera retrabalho e não produz dado nenhum para gerir capacidade, clima e
pressão sobre o território.

## A solução

| Quem usa | O que faz |
|---|---|
| **Operador do atrativo** (tablet ou web) | Fila → água com timer, contador de grupos, reservas, folio de pousada/restaurante, checkout Pix, recibo — **offline-first**, sincroniza quando o sinal volta |
| **Operador pelo WhatsApp** | Fala do jeito dele (“chegaram 12 pessoas, 2 crianças”), confirma o resumo e o grupo entra na fila do tablet, do painel e do telão |
| **Turista e guia** | Páginas públicas de atrativos e fila, app TWA na Play Store (teste fechado), voucher/QR do grupo |
| **Gestão do território** | Hub com ocupação em tempo real, telão de fila (TV kiosk), dados agregados e exportações para decisão |
| **Atrativo novo** | Autocadastro com Google, reivindicação de perfil com validação humana e chave de ativação de período de teste |

## Arquitetura em uma tela

```
┌──────────────────────────────┐   sync/outbox    ┌────────────────────────────┐
│ Tablet / Web do operador     │ ───────────────▶ │ PocketBase (Dokploy)       │
│ Flutter offline-first        │ ◀─────────────── │ backend autoritativo       │
└──────────────────────────────┘                  └─────────────┬──────────────┘
┌──────────────────────────────┐   REST           ┌─────────────▼──────────────┐
│ WhatsApp do operador         │ ───────────────▶ │ Hub Next.js                │
│ Evolution + Chatwoot         │   confirmação    │ painel · telão · público   │
└──────────────────────────────┘                  └─────────────┬──────────────┘
┌──────────────────────────────┐   webhook HMAC   ┌─────────────▼──────────────┐
│ Mercado Pago (Pix/split)     │ ───────────────▶ │ pay-api                    │
└──────────────────────────────┘                  │ ledger · tickets · repasse │
                                                  └────────────────────────────┘
```

Detalhes e decisões: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ·
[ADRs](docs/adr/) · [schema PocketBase](docs/POCKETBASE_SCHEMA.md) ·
[timezone](docs/TIMEZONE_POLICY.md) (armazena UTC, exibe `America/Sao_Paulo`).

## Começar em 5 minutos

Pré-requisitos e versões pinadas: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
Nenhuma credencial entra no build; ambientes e domínios:
[docs/operations/ENVIRONMENTS.md](docs/operations/ENVIRONMENTS.md).

```bash
# App do operador (Flutter) — staging, dados sintéticos
cp env/staging.example.json env/staging.local.json
flutter pub get
flutter analyze
flutter test
flutter run --flavor staging --dart-define-from-file=env/staging.local.json

# Hub (Next.js)
cd hub && npm ci && npm test && npm run build
```

Testes, CI e evidências: [docs/operations/CI_PLAN.md](docs/operations/CI_PLAN.md).
Deploy (Dokploy staging/produção): [runbook Dokploy](docs/operations/DOKPLOY_RUNBOOK.md) ·
[ambientes](docs/operations/ENVIRONMENTS.md). **Produção é gate humano** — ver abaixo.

## Estado, backlog e gates

- **Retomando depois de pausa (pesquisa/campo)?** Comece por
  [docs/operations/ESTADO_E_RETOMADA.md](docs/operations/ESTADO_E_RETOMADA.md):
  estado datado, mapa das 12 issues abertas, gates e o que fazer primeiro.
- **Índice de toda a documentação:** [docs/README.md](docs/README.md).
- **Backlog executável:** as [issues](https://github.com/rafaloct/jalapao-monitor-v2/issues)
  e o [roadmap #1](https://github.com/rafaloct/jalapao-monitor-v2/issues/1).
  `docs/BACKLOG.md` é registro histórico de observações, não fila.
- **Para agentes de IA:** [AGENTS.md](AGENTS.md) é o contrato de execução;
  [CLAUDE.md](CLAUDE.md) preserva o contexto técnico. Uma tarefa por branch/PR,
  sem segredo no git, sem dado real em teste, evidência antes de “pronto”.

### Gates que continuam humanos

Produção, dinheiro real, preço/modelo comercial, especificação de produto,
comunicação externa, dados reais/LGPD e compromissos com cliente/prefeitura
exigem decisão expressa do mantenedor. Merge com CI verde que não altere
nenhum desses itens segue as ordens permanentes registradas em
[Estado e retomada](docs/operations/ESTADO_E_RETOMADA.md#ordens-permanentes-e-gates).

## Estrutura do repositório

```
lib/            App Flutter do operador (tablet + web)
hub/            Hub Next.js: painel, telão, páginas públicas, ponte WhatsApp
apps/           TWA do turista (Play Store)
ops/            PocketBase (migrations/seed), Dokploy, VM GCP (desativada), pay-api
docs/           produto · operações · pesquisa · segurança · ADRs  → docs/README.md
tooling/        CI, builds web/APK, guardas de funcionalidades
test/           testes Flutter · hub/tests + hub/e2e para o Hub
```

Nada pronto some sem decisão: toda tela/botão/rota está em
[`docs/funcionalidades.json`](docs/funcionalidades.json) e o CI cobra isso.

## Pesquisa

O desenho nasce de revisão sistemática sobre gestão de fluxo em atrativos
naturais de capacidade limitada: [mapa da literatura](docs/research/LITERATURE_MAP.md).
Autoras e autores citados são convidados a comentar nossa leitura —
[guia PT/EN](docs/research/AUTORES-CONVIDADOS.md) e [CONTRIBUTING.md](CONTRIBUTING.md).
Citação não é endosso.

## Licença e realização

Uso acadêmico / pesquisa de extensão — UFT / FAPT / SEPLAN · 2026.
Tecnologia: TrioVia. Apresentação pública: <https://triovia.org/jalapao/apresentacao/>

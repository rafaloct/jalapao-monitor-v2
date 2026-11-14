# Proposta — Monetização e Productização do Jalapão Monitor

- **Tipo:** ideação / proposta de produto e negócio (não é implementação)
- **Branch:** `agent/idea-monetization-dokploy`
- **Base:** `main` @ `5c41614`
- **Papel deste documento:** registrar o caminho comercial do sistema e a
  arquitetura de deploy proposta, para decisão humana (Rafael). Nada aqui
  autoriza merge, deploy em produção ou piloto — ver limites em `AGENTS.md`.

> Status: **PROPOSTA**. Este documento não altera código, schema, infraestrutura
> nem autorização operacional. Qualquer passo comercial depende dos gates
> humanos já definidos (M6/piloto, aprovações institucionais, LGPD).

---

## 1. O que o sistema já é

O checkout implementa um sistema real e **já implantado**:

```
Tablet Flutter (offline-first, Hive)
   └─sync 30s─▶ PocketBase :8090 ──▶ Hub Next.js :3000
                  (pb.neruds.org)      (hub.neruds.org)
```

- Backend PocketBase e Hub servidos via **Cloudflare Tunnel** no VPS
  `srv1011336` (runbook `docs/operations/CLOUDFLARE_BACKEND.md`, implantado
  2026-10-09).
- Domínio de produto atual: `*.neruds.org`. Há um produto/empresa separado
  **Triovia** (`triovia.org`) com portal e checkout Pix já no ar.

Ou seja: a "versão monetizável" não é um app novo — é a **productização** de um
sistema de pesquisa já funcional em um produto/licença comercial.

## 2. Tese de monetização

O Jalapão Monitor resolve um problema real e caro para destinos turísticos:
**visibilidade do fluxo de visitantes** (entrada/saída por atrativo, ocupação de
fervedouros, reservas, origem geográfica). Hoje isso é feito com planilha,
contador manual ou não é feito — o que gera decisões de manejo e investimento
desinformadas.

**Comprador natural (B2G / B2B):**

| Segmento | Dor | O que compra |
|---|---|---|
| Prefeitura / Secretaria de Turismo | Plano de Manejo sem dados de fluxo | Licença + implantação + relatórios |
| ATO (Agência de Turismo) / FAPTO | Precisa provar impacto ao poder público e operadores | Dashboard + evidência para captar recursos |
| SEBRAE / associações | Fomento a turismo sustentável | Piloto + capacitação |
| Operadores (pousadas, restaurantes) | Ocupação e demanda por atrativo | Módulo de reservas/ocupação |
| Ministério/Estado do Turismo | Indicadores estaduais de fluxo | Consolidação multi-município |

**Modelo de receita proposto (a validar):**

1. **Piloto** — implantação subsidiada/gratuita em 1 território para gerar o
   case (depende do gate M6 + autorização de campo).
2. **Licenciamento por município/território** — SaaS ou licença anual por
   número de atrativos/localidades monitoradas.
3. **Implantação e capacitação** — serviço one-time (hardware de tablet,
   treinamento de monitores, configuração).
4. **Relatórios/insights** — assinatura de inteligência (ocupação, sazonalidade,
   origem de visitantes) vendida à gestão pública e privada.
5. **White-label / co-brand Triovia** — revenda como produto Triovia
   (encaixa na identidade "tecnologia que executa").

## 3. O que falta para monetizar (gaps reais)

Ordenados por dependência:

1. **Gate de piloto (M6 / issues #14, #15)** — go/no-go humano, restore,
   observabilidade, rollback. Sem piloto validado não há case comercial.
2. **Multi-tenant** — hoje o modelo é um território (Jalapão). Para vender a
   outros municípios é preciso isolar dados por tenant (decisão de arquitetura,
   provável ADR — depende da #2/#13).
3. **Autenticação/gestão por cliente** — a matriz de acesso (#13) prevê papéis;
   falta o onboarding self-service de um novo município.
4. **Domínio de produto** — `neruds.org` é o domínio de pesquisa; um produto
   comercial pede marca/domínio próprios (Triovia ou subdomínio dedicado).
5. **Billing** — cobrança recorrente. A Triovia já tem checkout Pix
   (`triovia-portal`, em produção no Dokploy) que pode ser reutilizado.
6. **LGPD / governança de dados** — dados de fluxo turístico podem envolver
   dados pessoais indiretos; parcerias com prefeituras exigem base legal e
   termo de uso. Revisão institucional obrigatória antes de comercializar.
7. **Proveniência institucional** — o sistema é produto de pesquisa
   UFT/FAPT/SEPLAN; comercializar pode exigir anuência/licenciamento
   institucional. **Bloqueio humano, não técnico.**

## 4. Arquitetura de deploy proposta (Dokploy)

O deploy atual é VPS + Cloudflare Tunnel. Como alternativa/complemento de
hospedagem gerenciada, este branch traz um pacote `ops/dokploy/` pronto para
subir **PocketBase + Hub** como `docker-compose` no projeto Dokploy **TrioVia**
(ou um projeto novo `jalapao-monitor`):

- `ops/dokploy/docker-compose.yml` — serviços `pocketbase` e `hub`
- `ops/dokploy/hub.Dockerfile` — build Next.js 14
- `ops/dokploy/pocketbase.Dockerfile` — PocketBase + migrations versionadas
- `ops/dokploy/.env.example` — variáveis (sem segredos)
- `ops/dokploy/README.md` — passo a passo no painel Dokploy

**TLS/domínio:** Dokploy/Traefik termina TLS na borda; o tunnel Cloudflare pode
ser mantido como camada adicional ou substituído. Domínios sugeridos:
`pb-jalapao.triovia.org` e `hub-jalapao.triovia.org` (ou subdomínio dedicado).

> **Isto é um protótipo de deploy, não um deploy.** `PRODUCTION_ALLOWED=NO`.
> A criação do serviço no Dokploy e o apontamento de DNS são ações humanas.

## 5. Caminho recomendado (sequência)

```
[piloto M6 validado]
      │
      ▼
[case + anuência institucional] ──gate humano──▶ [multi-tenant ADR]
      │                                              │
      ▼                                              ▼
[domínio/marca produto]                    [onboarding self-service]
      │                                              │
      └──────────────┬───────────────────────────────┘
                     ▼
        [billing via triovia-portal Pix]
                     ▼
        [primeiro cliente pagante — piloto comercial]
```

## 6. Decisões que precisam do mantenedor (Rafael)

- [ ] Autorizar a criação do serviço `jalapao-monitor` no Dokploy (ou confirmar
      reuso do projeto TrioVia) e o deploy de **staging** (não produção).
- [ ] Confirmar se a comercialização passa pela Triovia (co-brand) ou por
      entidade própria, e se há anuência UFT/FAPT/SEPLAN.
- [ ] Definir o primeiro piloto comercial (qual município/ATO) — depende do
      gate M6.
- [ ] Aprovar a direção multi-tenant (provável ADR nova) antes de qualquer
      schema/isolamento por cliente.
- [ ] Revisar base legal/LGPD para dados de fluxo antes de abrir a venda.

## 7. O que este PR NÃO faz

- Não faz merge em `main` (`MERGE_ALLOWED=NO`).
- Não faz deploy em produção (`PRODUCTION_ALLOWED=NO`).
- Não altera schema PocketBase, migrations, código do app ou do Hub.
- Não cria serviços no Dokploy — entrega apenas os arquivos versionados.

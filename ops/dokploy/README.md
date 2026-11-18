# Deploy no Dokploy — Jalapão Monitor (PocketBase + Hub)

Deploy versionado para o host **ipex** (`46.202.150.132`), projeto Dokploy
`jalapao-monitor`, isolado do Desenvolve TO. Contexto:
`docs/operations/CLOUDFLARE_BACKEND.md` e `docs/operations/ENVIRONMENTS.md`.

> O modo LOOP autônomo (`AGENTS.md` §"Modo LOOP") permite merge em `main`
> com CI verde; deploy de produção ocorre via integração Git do Dokploy.
> Deploy manual de produção continua exigindo autorização do mantenedor.

## O que sobe

| Serviço | Imagem | Porta | Função |
|---|---|---|---|
| `pocketbase` | `pocketbase/pocketbase:0.40.6` + migrations do repo | `8090` | Backend (SQLite, auth, realtime) |
| `hub` | Next.js 14 build próprio | `3000` | Dashboard do coordenador |

## Ambientes e domínios

| Ambiente | PocketBase | Hub |
|---|---|---|
| staging | `https://pb-jalapao-staging.ipexdesenvolvimento.cloud` | `https://jalapao-staging.ipexdesenvolvimento.cloud` |
| production | `https://pb-jalapao.ipexdesenvolvimento.cloud` | `https://jalapao.ipexdesenvolvimento.cloud` |

DNS: records A proxied na zona Cloudflare `ipexdesenvolvimento.cloud`
apontando para `46.202.150.132`; TLS terminado pelo Traefik/Dokploy
(Let's Encrypt).

## Passo a passo no Dokploy

1. **Projeto:** `jalapao-monitor` (já existe — não reutilizar TrioVia ou
   desenvolve-to).
2. **Ambiente:** `staging` primeiro; `production` após validação.
3. **Serviço:** *Compose* → source `git` → repo
   `rafaloct/jalapao-monitor-v2`, branch do ambiente, `composePath =
   ops/dokploy/docker-compose.yml`.
4. **Variáveis:** `NEXT_PUBLIC_PB_URL` conforme `.env.example` do ambiente.
5. **Domínios:** um por serviço na aba Domains (PB → `pb-jalapao*`,
   hub → `jalapao*`).
6. **Deploy:** build no host; acompanhar logs do Dokploy.

## Notas importantes

- **`NEXT_PUBLIC_PB_URL` é build-time.** O Next.js embute `NEXT_PUBLIC_*` no
  bundle durante `next build`. Trocar o valor exige rebuild do `hub`.
- **Migrations:** `pocketbase.Dockerfile` copia
  `ops/pocketbase/pb_migrations/` para `/pb/pb_migrations`; o `serve` aplica
  automaticamente. O volume `pb_data` persiste o SQLite e `pb_public`.
- **Volumes:** `pb_data` (dados + pb_public) e `pb_hooks`. Para migração
  entre VPS, basta mover o conteúdo de `pb_data` (ver runbook operacional).
- **Segurança:** nunca expor `/_` (admin PocketBase) sem Cloudflare Access
  ou autenticação — ver `docs/operations/CLOUDFLARE_BACKEND.md` §4.

## Wiring do Hub — `NEXT_PUBLIC_PB_URL` (validado 2026-11-17)

Cadeia completa, ponta a ponta:

```
Dokploy env (por ambiente)
  → compose build.args.NEXT_PUBLIC_PB_URL   (docker-compose.yml)
  → Dockerfile ARG/ENV                        (hub.Dockerfile)
  → next build inline no bundle cliente       (NEXT_PUBLIC_* é build-time)
  → src/lib/pb.ts → new PocketBase(PB_URL)
```

- `places-service.ts` consome o singleton `pb` — não lê env própria.
- `next.config.mjs` não precisa de configuração: `NEXT_PUBLIC_*` é resolvido
  automaticamente pelo Next.
- Todo o acesso ao PocketBase no hub é client-side (`app/page.tsx` é
  `'use client'`); não há API routes nem middleware — a URL precisa estar
  correta **no build**, valor em runtime não surte efeito no bundle.

Divergências encontradas e correções aplicadas neste ciclo:

- `hub.Dockerfile`: `ARG` sem default — build direto sem `--build-arg`
  produzia `ENV` vazio e `PocketBase('')`. Agora tem default
  `http://localhost:8090` (paridade com o compose e com `pb.ts`).
- `hub/src/lib/pb.ts`: `??` → `||` para tratar `NEXT_PUBLIC_PB_URL=""`
  como ausente (string vazia não é URL válida e `??` não a captura).
- `docker-compose.yml` mantém `environment.NEXT_PUBLIC_PB_URL` em runtime —
  redundante para `NEXT_PUBLIC_*` (já embutido no bundle), mantido como
  documentação/defesa para eventual código server-side futuro.

Riscos residuais (registrados, fora do escopo desta tarefa):

- Sem `NEXT_PUBLIC_PB_URL` configurada no ambiente, o hub sobe apontando
  para `localhost:8090` e as telas ficam vazias — todas as queries fazem
  `catch → []` silencioso. O build não falha: conferir o valor no Dokploy.
- Nenhum job de CI compila o hub (`ci.yml` cobre Flutter/docs/secrets);
  typecheck do TypeScript só ocorre no `next build` do deploy.
- `hub/.env.example` usa `127.0.0.1` e o fallback do código usa `localhost`
  — ambos loopback, divergência cosmética.

## Validação local (antes do Dokploy)

```bash
docker compose -f ops/dokploy/docker-compose.yml build
docker compose -f ops/dokploy/docker-compose.yml up -d
# PocketBase: http://localhost:8090/api/health (precisa publicar a porta
# ou usar docker compose port-forward para debug local)
```

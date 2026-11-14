# Deploy no Dokploy — Jalapão Monitor (PocketBase + Hub)

> **Protótipo / proposta.** `PRODUCTION_ALLOWED=NO` e `MERGE_ALLOWED=NO` em
> `AGENTS.md`. Este diretório entrega arquivos versionados; a criação do
> serviço, o deploy e o apontamento de DNS são ações humanas do mantenedor.
> Contexto completo: [`docs/proposals/MONETIZATION_PRODUCTIZATION.md`](../../docs/proposals/MONETIZATION_PRODUCTIZATION.md).

## O que sobe

| Serviço | Imagem | Porta | Função |
|---|---|---|---|
| `pocketbase` | `pocketbase/pocketbase:0.40.6` + migrations do repo | `8090` | Backend (SQLite, auth, realtime) |
| `hub` | Next.js 14 build próprio | `3000` | Dashboard do coordenador |

## Passo a passo no Dokploy

1. **Projeto:** usar o existente **TrioVia** ou criar `jalapao-monitor`.
2. **Ambiente:** criar `staging` primeiro (produção só após gate M6).
3. **Serviço:** *Compose* → source `git` → repo `rafaloct/jalapao-monitor-v2`,
   branch da entrega, `composePath = ops/dokploy/docker-compose.yml`.
4. **Variáveis:** adicionar `NEXT_PUBLIC_PB_URL` (ver `.env.example`). Para
   HTTPS no Hub, aponte para o domínio do serviço `pocketbase`.
5. **Domínios:** criar domínio por serviço no Dokploy/Traefik
   (ex.: `pb-jalapao.<dominio>` → `pocketbase:8090`,
   `hub-jalapao.<dominio>` → `hub:3000`). TLS é terminado na borda.
6. **Deploy:** disparar e acompanhar o build.

## Notas importantes

- **`NEXT_PUBLIC_PB_URL` é build-time.** O Next.js embute `NEXT_PUBLIC_*` no
  bundle durante `next build`. Por isso ela entra como `build.args` no compose —
  trocá-la exige rebuild, não só restart.
- **Migrations:** o `pocketbase.Dockerfile` copia
  `ops/pocketbase/pb_migrations/` para `/pb/pb_migrations`; o `serve` aplica
  automaticamente. O volume `pb_data` persiste o SQLite.
- **TLS/borda:** se mantiver o Cloudflare Tunnel atual (`pb.neruds.org` /
  `hub.neruds.org`), este compose é uma via alternativa/paralela. Não rodar os
  dois apontando para o mesmo domínio sem decisão de DNS.
- **Segurança:** nunca expor `/_` (admin PocketBase) sem Cloudflare Access ou
  autenticação — ver `docs/operations/CLOUDFLARE_BACKEND.md` §4.

## Validação local (antes do Dokploy)

```bash
docker compose -f ops/dokploy/docker-compose.yml build
docker compose -f ops/dokploy/docker-compose.yml up -d
# Hub:  http://localhost:3000   PocketBase: http://localhost:8090/_/
```

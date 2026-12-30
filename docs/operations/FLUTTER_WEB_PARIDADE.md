# Flutter Web do operador — paridade, incompatibilidades e fallbacks

Estado em 2026-12-20. O app do operador (tablet) também compila para o
navegador e pode ser hospedado em subrota (`triovia.org/app/`) ou domínio
próprio, sem instalar APK. **Nada aqui é deploy**: publicar em
`triovia.org` e subir o proxy do Hub em produção são gates de Rafael.

## Como buildar

```bash
bash tooling/web/build_web.sh                 # base-href /app/
BASE_HREF=/ bash tooling/web/build_web.sh     # domínio próprio
PB_URL=https://... HUB_PUBLIC_URL=https://... bash tooling/web/build_web.sh
```

Saída estática em `build/web/`. Requisitos de hospedagem:

- HTTPS obrigatório (GPS, câmera, scanner, service worker e IndexedDB
  durável dependem de origem segura).
- Fallback SPA para `index.html` **dentro** da subrota; assets com o
  prefixo da subrota (o `<base href>` do build cuida disso).
- `sqlite3.wasm` servido como `Content-Type: application/wasm`.
- COOP/COEP (`Cross-Origin-Opener-Policy: same-origin` +
  `Cross-Origin-Embedder-Policy: require-corp`) habilitam OPFS com locks
  (Safari), mas podem quebrar popup/OAuth e embeds — sem eles o Drift cai
  para OPFS compartilhado/IndexedDB, que funciona. Decidir na hospedagem.
- `PAY_DEVICE_KEY` **nunca** entra no build web (o script recusa).

## Matriz de paridade

| Função | Tablet (nativo) | Navegador | Fallback / limite exato |
|---|---|---|---|
| Telas do operador (fila, entrada, folio, cardápio, diárias, relatórios) | Sim | Sim, mesmo código | Layout pensado p/ tablet paisagem; celular estreito funciona sem garantia de ergonomia |
| Offline / PWA | Hive + outbox Drift (arquivo, WAL) | Hive/IndexedDB + outbox Drift Wasm (OPFS/IndexedDB) + service worker do Flutter | Limpar dados do site apaga fila local — sync precisa drenar antes de trocar de aparelho/origem. Cada origem (domínio/subrota) tem banco próprio |
| Sync PocketBase | HTTP + envelope | Idem (HTTP) | CORS do PocketBase precisa aceitar a origem web; conferir na hospedagem |
| Ativação por chave | POST Hub com Bearer | Idem, cross-origin com CORS allowlist (`OPERATOR_WEB_ORIGINS`) | Chave resgatada vincula a **conta**, não o navegador |
| Login do posto | E-mail+senha no cofre, re-login automático | Só token persiste; senha **não** é gravada | Token vencido = vincular de novo (cofre web guarda chave junto do dado) |
| Checkout Pix/externo/acumulado | Direto no pay-api com `X-Device-Key` | Proxy autenticado do Hub `/api/payments/operator/...` (Bearer do posto, escopo por place, chave server-side) | Sem `PAY_API_DEVICE_KEY` no Hub → 503 fail-closed. `triovia_checkout` exige `payout_term_days` 7/15/30 |
| Impressora térmica ESC/POS | LAN 9100, USB serial, Bluetooth SPP/BLE | **Indisponível**: sem TCP cru, `usb_serial` é Android-only, SPP clássico não existe na web | Jobs ficam na fila durável; comprovante em PDF pela janela de impressão (`printing` web) ou reimprimir no tablet. Bridge local é trabalho futuro |
| Câmera/galeria (foto do local) | `image_picker` + cópia p/ documentos | `image_picker` web (blob URL) + bytes em Hive/IndexedDB | 5 fotos × 5 MiB em base64 no IndexedDB da origem; limpar dados antes do sync perde os bytes e a op falha visível |
| GPS | `geolocator` nativo | Geolocation API | HTTPS + permissão por origem; precisão depende do aparelho/navegador; sem tela de configurações do app |
| Scanner QR | `mobile_scanner` nativo | `mobile_scanner` web (getUserMedia) | HTTPS + permissão de câmera; torch/zoom variam por navegador |
| Compartilhar/exportar CSV | Share sheet nativo | Download/compartilhamento web por bytes | — |
| Heartbeat/fleet | Reporta aparelho | Reporta como web | Sem MDM, sem inventário de hardware |
| Atualização | APK/OTA staging | Recarregar a página (service worker) | Aba antiga aberta continua na versão antiga até recarregar |

## O que foi mudado para compilar na web

- `dart:io` saiu de todo o código compartilhado (11 arquivos): transporte
  HTTP via `package:http`; banco via conexão condicional
  (`lib/db/db_connection*.dart`); galeria condicional arquivo × bytes;
  transportes de impressora condicionais com link indisponível no web.
- Scaffold `web/` PWA (manifest, ícones, `$FLUTTER_BASE_HREF`).
- Hub: proxy `/api/payments/operator/[...path]` com allowlist exata
  (orders/tickets do operador), escopo conta→place e CORS por allowlist;
  `/api/ativacao` ganhou o mesmo CORS.

## Pendências antes de hospedar (gates)

1. Rafael aprovar subrota/domínio e deploy (produção).
2. Hub em produção com `PAY_API_DEVICE_KEY` + `OPERATOR_WEB_ORIGINS`
   (e o mesmo em staging para provar ponta a ponta sem dinheiro real).
3. Conferir CORS do PocketBase para a origem escolhida.
4. Prova em navegador real: login do posto, ativação, fila offline→sync,
   checkout Pix de teste em staging, foto de galeria, GPS e scanner.
5. Decidir COOP/COEP na hospedagem (OPFS Safari × popup/OAuth).

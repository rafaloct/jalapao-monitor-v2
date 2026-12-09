# Contrato — Posição de fila no celular do turista (`queue_ticket` / notificação)

- **Status:** `DRAFT` — spec da onda CAMPO (`QUEUE-01`). Depende do fluxo fila→água existente e, opcionalmente, do `PrinterAdapter` (`PRN-01`) para o ticket impresso com QR.
- **Fundamento:** `RELATOS-DINAMICAS-JALAPAO.md` síntese #12 — a dor nº 1 do destino é a fila opaca de 1–3h; síntese #1 — a entidade da fila é o GRUPO (`G-###`), não a pessoa.

## 1. O "cruzamento" interno — uma chave, quatro consumidores

O código efêmero de grupo `G-###` (AUD-3, já implementado) é a chave de junção única:

```
G-042 ──┬── Tablet do monitor (fila/água/saída)
        ├── Telão/TV (/tv?place=…, rota existente TV-1)
        ├── Celular do turista (/fila/<token> — esta spec)
        └── Pousada/agência (origem do grupo; futuro compartilhamento)
```

Dados cruzados por `group_id` + `place_id` + stream de eventos `place_visits` — **nenhuma fonte nova de verdade**: o celular lê a mesma projeção que o tablet escreve.

## 2. Ticket e token

- No check-in do grupo, o sistema emite `queue_token` (opaco, alta entropia, sem PII — `N7`/`N9` da ACCESS_MATRIX) vinculado ao `group_id`.
- **Com impressora (PRN-01):** recibo não-fiscal (GH-85) com `G-###` grande + QR `https://jalapao.ipexdesenvolvimento.cloud/fila/<token>`.
- **Sem impressora:** monitor informa `G-###` verbalmente; turista abre `/fila` e digita o código (lookup público, somente leitura, retorna posição — nunca outros grupos por nome).

## 3. Página `/fila/<token>` (Hub, projeção pública sanitizada)

Mostra, com tipografia grande e zero cadastro:
- `G-###` e nome do atrativo
- **Posição na fila** (nº de grupos à frente) ou estado `na água` / `concluído`
- **Estimativa de espera** (§4)
- Regra local visível (ex.: "20 min por grupo quando há fila")
- Auto-refresh 15–30s (turista está no Wi-Fi do atrativo — pode ser realtime); PWA cache-first apenas para resistir a quedas pontuais do Wi-Fi

Restrições (LGPD/minimização): zero nomes, zero PII de outros grupos (posição é por código próprio), zero `actor_id`/`device_id` na resposta.

## 4. Estimativa de espera

`wait_est = grupos_a_frente × mediana_movel(ciclo_local)` onde `ciclo_local` = mediana dos últimos N=10 `water_at → exited_at` do `place_id` (fallback: `bath_time_limit` configurado; piloto mediu ~21 min). Atualizada a cada evento; exibida como faixa ("~40–60 min") — nunca precisão falsa.

## 5. Canais de notificação

> **Premissa corrigida pelo mantenedor (2026-12-07):** os atrativos **sempre têm Wi-Fi/internet** (Starlink ou local); sem sinal só o percurso/estrada — onde fila não existe. O celular do turista **está online dentro do atrativo**: real-time é o canal principal, não o degradado. Offline segue obrigatório apenas no tablet do monitor (outbox/sync) e irrelevante na estrada.

| Canal | Cobertura | Implementação |
|---|---|---|
| **Wi-Fi do atrativo (PRIMÁRIO)** | 100% no local | PWA `/fila/<token>` com realtime/polling 15–30s + **Web Push API** (Android Chrome, sem app instalado): "faltam 2 grupos", "seu grupo entrou na água", "tempo esgotando em 3 min" |
| Ticket QR + telão + verbal | fallback e para quem não quer celular | PRN-01 + rota `/tv` existente |
| Pós-sinal (estrada/vila/pousada) | quando sai do atrativo | Webhook → Triovia WhatsApp Cloud API (opcional fase 2): confirmação de visita, "como foi" — não fila |

## 6. Estado de espera inteligente (das dinâmicas reais)

- **Reentrada** ("voltar pro fim da fila") preserva o token — posição recalcula, página reflete.
- **Saída parcial** (grupo sai para fotos e volta) suspende cronômetro e mantém posição.
- **Comboio**: grupos do mesmo comboio recebem tokens sequenciais — a página pode mostrar "seu comboio: grupos 42–47".

## 7. Fora de escopo

- Cadastro/login do turista, app instalado, notificações push FCM nativas, dados pessoais, integração com voucher fiscal/TTS (flag opcional futura — síntese #10).

## 8. Addendum de implementação (QUEUE-01 — ciclo autônomo)

Implementação de referência no repo (decisões tomadas neste ciclo):

- **Token na collection `visits`** (não `place_visits`): a fila do fervedouro
  vive em `visits` (`VisitProvider.addToQueue` → `status='fila'`);
  `place_visits` só recebe registro na entrada na água. Migration:
  `ops/pocketbase/pb_migrations/1795600000_queue01_visits_queue_token.js`
  (`queue_token` text + pattern `^[a-z0-9]{20,40}$` + índice).
- **Emissão:** `SecureIds.short(24)` (~124 bits) no check-in; token vive no
  `configBox` (`qtok_<visitId>`), fora do adapter Hive, e viaja em todo
  upsert do registro via `VisitProvider._visitPayload`.
- **Endpoints Hub:** `GET /api/fila/posicao?token|code&place`,
  `GET /api/fila/locais`; páginas `/fila/[token]` (QR do ticket) e `/fila`
  (lookup `G-###` + atrativo). Sanitização na camada de rota — a resposta
  carrega só `code` (G-###/P-…), posição agregada, faixa de espera e label
  do atrativo; nunca `tablet_id`, ids internos, `origin_city` nem rótulos
  de outros grupos.
- **Ciclo local:** mediana dos últimos N=10 `entry_time→exit_time` do
  atrativo na `visits`; fallback fixo `CYCLE_FALLBACK_MINUTES = 21` (piloto)
  — `bathTimeMinutes` do `configBox` é config local do tablet e não é
  sincronizada ao PocketBase, então não pode alimentar o Hub.
- **QR do ticket:** `EscPosRenderer` ganhou `queueUrl` (payload do QR =
  `HUB_PUBLIC_URL/fila/<token>`; precede `JMV2-RCP1:`); `dashboard_screen`
  enfileira `queue_ticket` via `PrintQueueService` após `addToQueue` —
  sem impressora o job fica pendente e o check-in não bloqueia (PRN-01 §4).
- **Notificações:** `public/sw-queue.js` + opt-in na página
  (`Notification.requestPermission` + `registration.showNotification` na
  virada de estado do polling: "faltam ≤2 grupos" / "entrou na água").
  **Limite conhecido:** entrega Web Push com aba fechada exige backend
  VAPID + sender (#manual — `NEXT_PUBLIC_VAPID_PUBLIC_KEY` + rota de envio
  ficam como follow-up; a inscrição já é tentada quando a chave existir).
- **Comboio/reentrada parcial** (§6) não implementados neste ciclo —
  dependem de modelagem de "comboio" e de suspensão de ciclo no app;
  a posição por `group_id` já tolera reentrada (ordena pelo `arrival_time`
  do registro de fila mais antigo do grupo).

# Push da fila do turista (Web Push/VAPID) — operação

Issue #324. Este documento descreve como gerar, instalar e rotacionar as
chaves VAPID do Hub e como o envio é disparado (watcher realtime do PR
#349 + redes de segurança). **Nenhum valor real vai neste arquivo, no
repositório ou no chat** — chave privada é segredo de produção, gerado e
instalado pelo mantenedor.

> **Código mesclado ≠ ativado.** Watcher e push existirem na `main` não
> significa push ligado em produção: ativação exige, por ambiente,
> migration `1798400000` aplicada, conta de serviço do Hub, variáveis
> VAPID instaladas e validação com grupo sintético (passos abaixo).
> Produção é gate humano da #324.

## Como funciona (resumo)

- O turista ativa os avisos na página `/fila/<token>`; o navegador cria a
  inscrição Web Push e o Hub a guarda no PocketBase
  (`queue_push_subscriptions`, migration
  [`1798400000_push01_queue_push`](../../ops/pocketbase/pb_migrations/1798400000_push01_queue_push.js)),
  com o token da fila apenas hasheado. Só a conta de serviço do Hub
  (`hub-servico@…`) lê/escreve nessa collection.
- A chamada do grupo é a transição `fila → agua` em `visits` (escrita pelo
  tablet direto no PocketBase). Quem percebe a mudança e aciona a
  varredura de envio, em ordem:
  1. **Gatilho primário — watcher realtime**
     ([`hub/src/lib/push-watcher.ts`](../../hub/src/lib/push-watcher.ts),
     fiação em
     [`push-watcher-runtime.ts`](../../hub/src/lib/push-watcher-runtime.ts),
     sobe no boot do servidor via
     [`hub/src/instrumentation.ts`](../../hub/src/instrumentation.ts)):
     mantém uma conexão SSE com o `/api/realtime` do PocketBase,
     autenticada com a conta de serviço, assinando `visits/*`. Qualquer
     criação/edição/exclusão de visita agenda uma varredura com debounce
     de 500 ms (coalesce rajadas, ex.: tablet sincronizando vários
     grupos), sem depender de polling de turista. Se a conexão cai,
     reconecta com backoff exponencial (1 s, dobrando até 60 s) e faz uma
     varredura de reconciliação a cada (re)conexão, cobrindo eventos
     perdidos enquanto estava fora. Sem VAPID ou sem conta de serviço o
     watcher nem sobe (logado, ver "Diagnóstico"). Com múltiplas réplicas
     do Hub, cada processo mantém seu watcher.
  2. **Rede de segurança — disparo oportunista:** a cada consulta
     `GET /api/fila/posicao`, com throttle de 15 s por processo (a
     varredura cobre todas as inscrições ativas do dia, não só a de quem
     consultou).
  3. **Rede de segurança — cron externo (opcional):** rota protegida
     `POST /api/fila/push/dispatch`, pensada para cron de 1 min.
- O watcher não decide quem recebe push: só aciona a mesma varredura dos
  demais gatilhos. Envio idempotente por evento
  (`approaching`/`next`/`called` por dia BRT) via índice único em
  `queue_push_deliveries` — evento duplicado, reconexão, varredura extra
  ou réplicas simultâneas não geram push duplicado. Inscrição
  expirada/revogada (404/410 do serviço de push) é apagada
  automaticamente.
- Sem as variáveis abaixo, o push fica desligado (e o watcher não sobe) e
  a fila se comporta como antes (alerta local com a página aberta). Nada
  quebra. Se só o watcher cair, o envio degrada para o comportamento
  oportunista/cron, sem quebrar a fila.

## Variáveis (só no servidor do Hub)

| Variável | O que é |
|---|---|
| `VAPID_PUBLIC_KEY` | Chave pública P-256 em base64url (vai ao navegador pela rota `GET /api/fila/push`) |
| `VAPID_PRIVATE_KEY` | Chave privada correspondente — **segredo**, nunca `NEXT_PUBLIC_`, nunca commit |
| `VAPID_SUBJECT` | `mailto:` de contato da operação ou URL `https:` (exigência do VAPID) |
| `QUEUE_PUSH_WATCHER` | Opcional: `off` desliga só o watcher (escape operacional, sem deploy de código; envio volta a oportunista/cron). Vazio/ausente = watcher ligado quando o push está configurado |
| `PUSH_DISPATCH_SECRET` | Opcional: segredo do header `Authorization` da rota de dispatch para cron externo; sem ele a rota responde 404 |

Pré-requisitos além das chaves: migration `1798400000` aplicada no
PocketBase do ambiente e conta de serviço do Hub configurada
(`PB_SERVICE_EMAIL`/`PB_SERVICE_PASSWORD`, conta `hub-servico@…` criada com
`ops/pocketbase/criar-contas.py --servico`). É essa conta que o watcher usa
para assinar `visits/*` no realtime — se ela não conseguir assinar, o log
mostra a falha (ver "Diagnóstico") e o envio segue só pela rede de
segurança.

## Gerar um par de chaves (ação humana)

Em máquina confiável, com Node:

```bash
npx web-push generate-vapid-keys
```

O comando imprime `publicKey`/`privateKey`. Instale os valores direto no
cofre/ambiente do Hub (Dokploy/VM), sem colar em issue, PR ou chat. Defina
`VAPID_SUBJECT` como um `mailto:` que a operação realmente lê — serviços de
push usam esse contato em caso de abuso/problema.

## Ativar em um ambiente

1. Aplicar a migration `1798400000_push01_queue_push` no PocketBase do
   ambiente (staging primeiro; produção é gate humano).
2. Confirmar a conta de serviço do Hub ativa nesse PocketBase.
3. Definir as três variáveis VAPID no Hub, garantir que
   `QUEUE_PUSH_WATCHER` **não** está `off` e reiniciar/redeployar (o
   watcher sobe no boot; mudar variável sem reiniciar não o liga/desliga).
4. Conferir no log do Hub a linha
   `[push-watcher] conectado ao realtime do PocketBase (visits/*)`.
   Sem ela, o gatilho primário não está de pé — ver "Diagnóstico" antes
   de seguir; o push ainda pode sair pela rede de segurança, mas isso não
   valida o watcher.
5. (Opcional, recomendado como rede de segurança) Cron externo a cada
   1 min: `POST https://<hub>/api/fila/push/dispatch` com
   `Authorization: Bearer <PUSH_DISPATCH_SECRET>`. Com o watcher de pé o
   cron não é o caminho principal; ele cobre queda do watcher/realtime.
6. Validar com um grupo sintético **sem depender de polling**: ativar
   avisos na página da fila, fechar a página (e nenhuma outra página de
   fila consultando posição), mover o grupo no tablet e confirmar a
   notificação. Assim a entrega prova o watcher, não o disparo
   oportunista.
7. (Opcional, em staging) Validar a degradação: `QUEUE_PUSH_WATCHER=off`
   + reiniciar, conferir o log de desligado e que o envio volta a sair
   pelo poll/cron; depois remover o `off` e reiniciar.

## Diagnóstico (logs do Hub)

Todas as linhas do watcher têm o prefixo `[push-watcher]`:

| Log | Significado / ação |
|---|---|
| `conectado ao realtime do PocketBase (visits/*)` | Watcher de pé; gatilho primário ativo (e varredura de reconciliação agendada) |
| `desligado por QUEUE_PUSH_WATCHER=off; push só oportunista/cron` | Escape operacional ligado; remover o `off` e reiniciar para religar |
| `push não configurado (VAPID/conta de serviço); watcher não sobe` | Faltam variáveis VAPID e/ou `PB_SERVICE_*`; push desligado no ambiente |
| `realtime indisponível (<erro>); push segue pelo gatilho oportunista/cron` | Falha de conexão/assinatura no `/api/realtime` (ex.: `realtime respondeu HTTP …`, `assinatura realtime HTTP …`): conferir PocketBase no ar, `NEXT_PUBLIC_PB_URL`/URL interna alcançável pelo Hub e conta de serviço válida. Reconecta sozinho com backoff |
| `conexão realtime encerrada; reconectando` | Conexão SSE caiu/foi encerrada; reconexão automática + reconciliação ao voltar. Repetição constante = investigar rede/proxy entre Hub e PocketBase (SSE de longa duração) |
| `varredura acionada falhou: <erro>` | Evento chegou, mas a varredura de envio falhou; investigar o erro (PocketBase, VAPID, serviço de push). Próximo evento/poll/cron tenta de novo; idempotência evita duplicar |

Testes do watcher: [`hub/tests/push-watcher.test.ts`](../../hub/tests/push-watcher.test.ts)
(parser SSE, debounce, reconexão/backoff, reconciliação) e
`hub/tests/push-queue.test.ts` (varredura/idempotência).

## Rotação

Trocar o par de chaves invalida as inscrições existentes (o navegador
amarra a inscrição à chave pública). Rotação planejada:

1. Gerar o novo par e instalar no Hub (as três variáveis juntas) e
   reiniciar — o watcher sobe de novo no boot; conferir a linha de
   `conectado` no log.
2. Inscrições antigas passam a falhar no envio e são limpas no 404/410;
   turistas com a página aberta se reinscrevem ao reativar os avisos.
3. Como a fila é do dia, o impacto prático é no máximo o restante do dia —
   prefira rotacionar fora do horário de operação.

Em caso de vazamento da chave privada: rotacionar imediatamente (passos
acima) e tratar a chave antiga como comprometida — ela permite enviar push
em nome do Hub para as inscrições existentes.

## Limites conhecidos

- iOS exige o site instalado na tela inicial (PWA) para Web Push; fora
  disso, o turista fica com o alerta local da página aberta.
- Endpoints de push fora da allowlist de hosts conhecidos (FCM, Mozilla,
  Apple, WNS) são recusados na inscrição — proteção contra SSRF.
- O watcher é por processo do Hub e depende do realtime do PocketBase
  alcançável a partir do Hub. Com o watcher fora do ar (realtime
  indisponível, `QUEUE_PUSH_WATCHER=off`) e sem nenhuma página de fila
  aberta consultando nem cron externo, não há varredura naquele instante;
  o próximo poll, dispatch ou a reconciliação da reconexão envia (TTL de
  1 h no serviço de push).

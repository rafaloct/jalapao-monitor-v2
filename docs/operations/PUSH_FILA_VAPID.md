# Push da fila do turista (Web Push/VAPID) — operação

Issue #324. Este documento descreve como gerar, instalar e rotacionar as
chaves VAPID do Hub. **Nenhum valor real vai neste arquivo, no repositório
ou no chat** — chave privada é segredo de produção, gerado e instalado pelo
mantenedor.

## Como funciona (resumo)

- O turista ativa os avisos na página `/fila/<token>`; o navegador cria a
  inscrição Web Push e o Hub a guarda no PocketBase
  (`queue_push_subscriptions`, migration `1798400000_push01_queue_push`),
  com o token da fila apenas hasheado. Só a conta de serviço do Hub
  (`hub-servico@…`) lê/escreve nessa collection.
- A chamada do grupo é a transição `fila → agua` em `visits` (escrita pelo
  tablet). Não há cron/worker no Hub: o envio é disparado de forma
  oportunista (throttle de 15 s) a cada consulta `GET /api/fila/posicao` e,
  opcionalmente, pela rota protegida `POST /api/fila/push/dispatch` chamada
  por um cron externo.
- Envio idempotente por evento (`approaching`/`next`/`called` por dia BRT)
  via índice único em `queue_push_deliveries`. Inscrição expirada/revogada
  (404/410 do serviço de push) é apagada automaticamente.
- Sem as variáveis abaixo, o push fica desligado e a fila se comporta como
  antes (alerta local com a página aberta). Nada quebra.

## Variáveis (só no servidor do Hub)

| Variável | O que é |
|---|---|
| `VAPID_PUBLIC_KEY` | Chave pública P-256 em base64url (vai ao navegador pela rota `GET /api/fila/push`) |
| `VAPID_PRIVATE_KEY` | Chave privada correspondente — **segredo**, nunca `NEXT_PUBLIC_`, nunca commit |
| `VAPID_SUBJECT` | `mailto:` de contato da operação ou URL `https:` (exigência do VAPID) |
| `PUSH_DISPATCH_SECRET` | Opcional: segredo Bearer da rota de dispatch para cron externo |

Pré-requisitos além das chaves: migration `1798400000` aplicada no
PocketBase do ambiente e conta de serviço do Hub configurada
(`PB_SERVICE_EMAIL`/`PB_SERVICE_PASSWORD`, conta `hub-servico@…` criada com
`ops/pocketbase/criar-contas.py --servico`).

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
3. Definir as três variáveis VAPID no Hub e reiniciar/redeployar.
4. (Opcional, recomendado) Cron externo a cada 1 min:
   `POST https://<hub>/api/fila/push/dispatch` com
   `Authorization: Bearer <PUSH_DISPATCH_SECRET>`. Sem o cron, o envio
   depende de alguma página de fila estar consultando posição.
5. Validar com um grupo sintético: ativar avisos na página da fila, fechar
   a página, mover o grupo no tablet e confirmar a notificação.

## Rotação

Trocar o par de chaves invalida as inscrições existentes (o navegador
amarra a inscrição à chave pública). Rotação planejada:

1. Gerar o novo par e instalar no Hub (as três variáveis juntas).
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
- Sem cron externo e sem nenhuma página de fila aberta consultando, não há
  varredura e portanto não há push naquele instante; o próximo poll ou
  dispatch envia (TTL de 1 h no serviço de push).

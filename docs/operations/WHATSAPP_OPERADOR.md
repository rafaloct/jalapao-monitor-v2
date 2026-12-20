# Operação do atrativo por WhatsApp (WA-1) — runbook

O operador escreve no WhatsApp oficial da TrioVia ("chegaram 12 pessoas, 2 crianças"),
recebe um resumo, responde SIM e o grupo entra na fila do fervedouro. Este runbook
cobre como ligar, pausar, vincular operadores, reconectar o WhatsApp, trocar o
segredo, ler a auditoria e reverter. Código: `hub/src/lib/whatsapp-operator*.ts` e
`hub/src/app/api/whatsapp/operador/route.ts` (PR #452). Schema:
[`POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md) (seção WA-1).

> Nenhum segredo neste documento. Segredos ficam no env do Dokploy e em arquivos
> root-only no servidor (`/root/secrets/…`). Nunca em chat, repo, log ou relatório.

## 1. Como funciona

```
WhatsApp do operador
  → Evolution API (instância do número oficial; integração nativa com o Chatwoot)
  → Chatwoot (inbox do WhatsApp; Agent Bot ligado à inbox)
  → POST /api/whatsapp/operador?token=<WHATSAPP_BRIDGE_SECRET>  (Hub)
  → PocketBase (visits + whatsapp_operator_events)
  → tablet (pull de visits por atrativo), painel, telão
```

- **Quem pode operar:** só números com vínculo **ativo** em `whatsapp_operator_links`.
  Número sem vínculo: nenhuma escrita, nenhuma resposta, nada salvo.
- **O que grava (v1):** só `fila.chegada`, e só depois do SIM. Proposta vale 15 min.
  NÃO descarta. Mensagem nova substitui a proposta.
- **O que só lê:** "como tá a fila?".
- **O que não grava ainda:** caixa, cobrança, reserva, consumo, perfil. O bot responde
  para usar o app do tablet.
- **Fallback humano:** "atendente" (ou 3 mensagens sem sentido seguidas) muda a
  conversa para `open` no Chatwoot. Com a conversa `open` o bot fica calado. Para
  devolver ao bot, a equipe marca a conversa como **pendente** no Chatwoot.
- **Idempotência:** um evento de auditoria por conversa+mensagem (índice único).
  Webhook reentregue responde `{"status":"duplicate"}` e não grava. A visita tem id
  determinístico derivado da proposta: SIM repetido não duplica.
- **Código do grupo:** faixa `G-9001…` (`tablet_id = WHATSAPP-9`), sem colidir com os
  tablets 1–8.

## 2. Peças e onde ficam

| Peça | Onde | Observação |
|---|---|---|
| Evolution API | `evolution.ipexdesenvolvimento.cloud`, no servidor ipex (compose Dokploy `projeto-tds`) | Imagem `evoapicloud/evolution-api:latest` (sem versão fixa; respondia 2.3.7 em 20/12) |
| Instância do número oficial | `triovia-whatsapp` | Integração Chatwoot ligada (conta 1, inbox "WhatsApp TrioVia"); também manda eventos ao n8n |
| Chatwoot | `chat.triovia.org`, compose Dokploy `chatwoot` (TrioVia/production) | v4.12.1 |
| Inbox oficial | "WhatsApp TrioVia" (id 1) | **Sem** bot da ponte até a promoção (fatia F) |
| Inbox de teste | "Teste ponte WhatsApp (staging)" (id 2, Channel::Api) | Bot "Ponte WhatsApp staging" (id 1) → Hub de staging |
| Hub | prod: `jalapao-hub-prod`; staging: `jalapao-hub-staging-41weur` (branch `develop`) | Rota em 404 sem as 5 variáveis |
| PocketBase | prod: VM GCP `jalapao-prod`; staging: Dokploy `jalapao-pb-staging-bocnsm` | Migration `1799400000_wa1_whatsapp_operator.js` |
| Atendimento automático (n8n) | fluxo "TrioVia — WhatsApp Concierge & Captação 24/7", recebe da Evolution e responde por ela | Pula os números da lista `OPERADORES_JALAPAO` (seção 4) |

Variáveis do Hub (todas obrigatórias; repassadas pelo `ops/dokploy/docker-compose.yml`):

| Variável | Conteúdo |
|---|---|
| `WHATSAPP_BRIDGE_SECRET` | ≥ 32 caracteres aleatórios (`openssl rand -hex 32`) |
| `CHATWOOT_URL` | `https://chat.triovia.org` (precisa ser https) |
| `CHATWOOT_BOT_TOKEN` | token do **Agent Bot** (nunca o token de uma pessoa) |
| `CHATWOOT_ACCOUNT_ID` | conta do Chatwoot (1) |
| `CHATWOOT_INBOX_ID` | inbox que o Hub aceita (teste = 2; oficial = 1) |

## 3. Pausar e religar

Do mais leve ao mais forte. Nenhum apaga conversa nem registro.

1. **Uma conversa:** marcar como aberta (`open`) no Chatwoot. O bot para nela.
2. **A inbox inteira:** no Chatwoot, configurações da inbox → Bot → desligar/remover
   o bot. As mensagens seguem chegando ao Chatwoot normalmente.
3. **O Hub:** apagar `WHATSAPP_BRIDGE_SECRET` no env do Dokploy e redeploy. A rota
   volta a 404; o Chatwoot registra falha de webhook, nada mais.

Religar = desfazer o passo usado. Conferir com o teste da seção 8.

## 4. Vincular e desvincular operador

Só a gestão (`gestor`, `coordenador`, `admin`) cria ou altera vínculos. Vínculo é
credencial operacional: confirmar o número com o dono do atrativo por canal
independente, como no anti-sequestro do autocadastro.

- **Criar:** registro em `whatsapp_operator_links` com `user_id` (conta do operador),
  `place_id`, `whatsapp` (só dígitos com 55, ex.: `5563912345678`), `role`
  (`operador` ou `gerente`), `active = true`, `linked_by`.
- **Trocar número:** desativar o vínculo antigo (`active = false`) e criar outro. O
  índice só permite um vínculo ativo por número.
- **Desvincular:** `active = false`. Nada se apaga.
- O bot aceita o número com ou sem o nono dígito.
- **Também no n8n:** o atendimento automático do número oficial responde a todo
  contato que não esteja na lista `OPERADORES_JALAPAO`, no nó `ParseInbound` do fluxo
  "Concierge & Captação 24/7". Ao vincular, incluir o número nessa lista; ao
  desvincular, tirar. Sem isso o operador recebe duas respostas (ponte e n8n). A
  lista aceita o número com ou sem o nono dígito. Depois de editar no n8n, publicar
  o fluxo.

## 5. Reconectar o WhatsApp (Evolution)

Sinal: mensagens param de chegar ao Chatwoot. Em 18/12 a instância caiu com código 401
(sessão encerrada pelo WhatsApp) no minuto em que o servidor ipex voltou de uma queda.

1. Ver o estado: no manager da Evolution, ou consultando o estado da instância com a
   API key (lida do cofre, nunca colada em chat).
2. Se `close`: gerar o QR no manager e **escanear com o aparelho do número oficial**.
   Esse passo é sempre do dono do número.
3. Confirmar `open` e mandar uma mensagem de teste de outro WhatsApp: ela deve
   aparecer na inbox "WhatsApp TrioVia".

Enquanto a instância estiver fechada, nada chega ao Hub e nada é gravado.

## 6. Trocar o segredo do webhook

Fazer ao suspeitar de vazamento e periodicamente. **Atenção:** o Chatwoot grava nos
logs do Sidekiq a URL do bot com `?token=…`. Quem lê os logs do container do Chatwoot
vê o segredo. Restringir o acesso a esses logs e trocar o segredo ao dar acesso a
alguém novo.

1. Gerar o novo valor no servidor (`openssl rand -hex 32`) direto num arquivo
   root-only.
2. Atualizar `WHATSAPP_BRIDGE_SECRET` no env do Hub (Dokploy) e fazer redeploy.
3. Atualizar a URL do bot no Chatwoot para `…/api/whatsapp/operador?token=<novo>`.
4. Testar (seção 8). Entre os passos 2 e 3 o bot recebe 401: fazer em sequência.

Trocar o token do bot: regenerar no Chatwoot e atualizar `CHATWOOT_BOT_TOKEN`.

## 7. Ler a auditoria

Coleção `whatsapp_operator_events` (append-only; leitura só gestão e conta de serviço).

- Por conversa: `chatwoot_conversation_id = "<id>"`, ordenar por `occurred_at`.
- Por atrativo: `place_id = "<id>"`.
- Sequência normal de uma chegada: `proposto` → `confirmado` → `gravado` (com
  `record_id` da visita).
- Outros tipos: `recusado` (NÃO), `leitura` (consulta), `esclarecimento`,
  `nao_habilitado`, `ajuda`, `humano`, `erro`.
- Telefone só mascarado (`5563*****1234`). `text_excerpt` guarda até 160 caracteres
  da mensagem do operador. Ainda não há rotina automática de retenção.

Corrigir uma chegada errada: no tablet ou painel, como qualquer grupo (status
`removido`). O evento de auditoria fica.

## 8. Teste rápido (staging)

Com a inbox de teste (id 2) e o vínculo sintético (`5563900000001` → "Fervedouro
Sintetico WA-1 (teste)"):

1. `POST /api/whatsapp/operador` sem token → **401** (rota ligada) ou **404** (desligada).
2. Mensagem de entrada na inbox de teste: "chegaram 4 pessoas" → resumo com SIM.
3. "sim" → "Pronto: … código G-9xxx". Conferir a visita em `visits` (`WHATSAPP-9`).
4. "como tá a fila?" → contagem sem pedir confirmação.
5. Reenviar o mesmo webhook do SIM → `{"status":"duplicate"}`.

Prova completa de 20/12: chegada com e sem SIM, NÃO, consulta, reentrega, número
desconhecido, "atendente" e token errado. G-9001 e G-9002 no staging.

## 9. Reverter

- **Desligar sem perder nada:** seção 3 (bot fora da inbox e/ou env vazio). Conversas,
  visitas e auditoria continuam.
- **Remover do schema:** só se necessário, com backup do PocketBase antes. O down da
  migration `1799400000` apaga as duas coleções WA-1 (vínculos e auditoria) e
  restaura a regra antiga de `visits`. As visitas já criadas ficam.
- Backups usados na fatia D (no servidor ipex): PocketBase de staging antes da
  migration e env do Hub de staging antes das variáveis.

## 10. Antes da produção (fatia F)

Cada item precisa do sim do mantenedor:

- [x] Atendimento automático do n8n pula operadores (lista `OPERADORES_JALAPAO`,
      vazia, aplicada em 20/12; cópia do fluxo anterior no servidor ipex).
- [ ] Backup do PocketBase de produção e aplicação da migration `1799400000` na VM.
- [ ] Variáveis no Hub de produção com segredo novo (não reutilizar o de staging).
- [ ] Bot ligado à inbox oficial (id 1) com `CHATWOOT_INBOX_ID=1`, ciente de que
      todas as conversas novas da inbox passam a nascer `pending`.
- [ ] Definir quem atende no fallback humano e em que horário.
- [ ] Primeiro atrativo e operador reais vinculados, com o texto das respostas aprovado.
- [ ] Verificar no tablet e no telão do atrativo piloto (não verificado no staging).

## Limites conhecidos

- Extrator por regras (sem LLM). Mensagens muito livres caem em esclarecimento.
- Fila por WhatsApp só para fervedouro.
- Segredo visível nos logs do Chatwoot (seção 6).
- Evolution em `latest`: um pull pode mudar de versão sem aviso.
- Lista de operadores em dois lugares (vínculo no PocketBase e lista no n8n): manter
  as duas iguais ao vincular ou desvincular.

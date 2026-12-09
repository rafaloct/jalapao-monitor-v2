# ESTUDO DE GAPS OPERACIONAIS — sessão contínua

> Arquivo de rastreio anti-compaction. Atualizado conforme o trabalho avança.
> Última atualização: sessão PAY-8+OTA (2026-01).

## Estado das frentes paralelas

| Frente | Estado |
|---|---|
| OTA Headwind (APK PAY-8 no catálogo + config 6) | 🔄 em andamento |
| TAB-02 com APK final | ✅ instalado via adb (garantia); OTA validará a cadeia |
| Estudo de gaps | ✅ concluído — ver abaixo |
| Correções prioritárias | ✅ implementadas e commitadas (`7d0eb40`) |

---

## GAP-1 — Demora do PIX (severidade: ALTA)

### Diagnóstico (lido em `lib/widgets/entrance_charge_sheet.dart`)

1. **Sheet é modal bloqueante** — enquanto o operador espera o PIX de um
   turista, **não consegue registrar a chegada do próximo grupo**. Em fila
   de atrativo isso é o pior cenário possível.
2. **Timeout silencioso**: polling de 3s × 60 tentativas = **3 minutos**;
   ao estourar, `t.cancel()` simplesmente para de consultar — o sheet fica
   eternamente no estágio PIX com o QR parado, **sem nenhum feedback nem
   caminho de resolução** (`_startPolling`).
3. **Sem caminho "em segundo plano"**: o operador não pode fechar o sheet
   e recuperar o ticket depois — não existe histórico de cobranças no app.

### Fato que destrava a solução

O servidor **já emite o ticket automaticamente** quando o webhook do MP
confirma o PIX (module=ticket), e `ticketForOrder` é **idempotente** —
reemitir devolve o mesmo ticket. Ou seja: **fechar o sheet é seguro no
servidor**; o que falta é o operador conseguir recuperar/reexibir o ticket.

### Proposta implementada (esta sessão)

- [x] Timeout deixa de ser silencioso: ao estourar as 60 tentativas, o
  sheet transita para estágio de resolução com 2 opções seguras:
  **"VERIFICAR DE NOVO"** (re-checa agora e reinicia o ciclo se ainda
  pendente) e **"FECHAR — TICKET SAI SOZINHO"** (webhook auto-emite).
  **Conversão PIX-MP→externo deliberadamente NÃO implementada**: ordem
  PIX do Mercado Pago pode liquidar depois — confirmar como externo
  criaria dupla cobrança. Depende de decisão de produto/financeiro.
- [x] No estágio PIX, aviso explícito ao operador: *"pode fechar a
  qualquer momento — quando o PIX cair, o ticket é emitido
  automaticamente no servidor"* + botão "FECHAR E AGUARDAR".
- [ ] (futuro, documentado) Histórico de cobranças do dia na tela do
  atrativo para reexibir ticket/QR — depende de decisão de produto.

## GAP-2 — Cancelamento de registro/cobrança (severidade: ALTA)

### Diagnóstico

- **Fervedouro**: já existe "Remover da fila" (`dashboard_screen.dart` ~1555). ✅
- **Counter (cachoeira/praia/cultural/loja/fazenda)**: **não existe como
  desfazer um registro errado**. Erro típico de campo: tocou 10 pessoas
  em vez de 1, grupo desistiu depois de registrado, registro duplicado.
  Cards só têm ENTROU/SAIU; `registerExit` existe mas não há delete/undo.
- **Cobrança**: sem estorno/cancelamento — mas ordem `pending` expira
  sozinha no MP e ordem externa confirmada é atestado do operador.
  Estorno de PIX pago é decisão de produto/financeiro — **não implementar
  sem decisão humana** (fica documentado).

### Proposta implementada (esta sessão)

- [x] **Long-press no card do grupo** (counter) abre menu de correção:
  **"Remover registro"** (com confirmação e motivo livre do operador) —
  marca `status: cancelled` + `cancellation_reason` em vez de apagar
  (preserva trilha de auditoria — dado de pesquisa). Grupo cancelado sai
  das contagens/ocupação.

## GAP-3 — Edição de registro (ex.: cidade de origem) (severidade: MÉDIA)

### Diagnóstico

`origin_city` é capturada no diálogo de registro mas **não existe nenhum
caminho de edição** — nem cidade, nem número de pessoas. Erro de digitação
vira dado errado permanente na pesquisa.

### Proposta implementada (esta sessão)

- [x] Mesmo menu do long-press: **"Corrigir dados"** abre diálogo com
  cidade de origem e nº de pessoas editáveis; salva via outbox (sync
  normal). Mantém `arrival_time` original — edição nunca reescreve a
  cronologia, só os atributos.

## GAP-4 — Turista acompanhar a fila (severidade: ALTA — parcialmente coberto)

### O que JÁ existe (descoberta importante)

- `queue_token` opaco é gerado no check-in do grupo e vai na outbox
  (`visit_provider.dart` 178-249) ✅
- Hub tem página pública **`/fila/<token>`** (`hub/src/app/fila/[token]/page.tsx`)
  com polling de posição via `api/fila` — shell estático, tolera Wi-Fi ruim ✅
- Ticket impresso carrega QR `/fila/<queue_token>` quando o adapter declara
  `supportsQr` ✅

### Os gaps reais

1. **Sem impressora, o turista não recebe nada** — o QR só existe no papel.
   Fallback necessário: **exibir o QR na própria tela do tablet** para o
   turista fotografar com o celular (custo quase zero, altíssimo valor).
2. **A página `/fila/` precisa de validação end-to-end** em staging (token
   real → posição real). O 404 em `/fila/teste` é esperado (token inválido
   por formato) — não é evidência de deploy quebrado.
3. **Counter (cachoeira) não tem conceito de fila** — é contagem simples.
   Não se aplica; fila é do fervedouro. Confirmar se algum atrativo com
   contador precisa de fila (decisão de produto — documentado).

### Proposta implementada (esta sessão)

- [x] **Fallback sem impressora implementado**: sem impressora pareada
  (`printerRef == null`), o QR `/fila/<token>` aparece **automaticamente**
  na tela do tablet após o check-in para o turista fotografar (antes da
  oferta de cobrança — foto é rápida). **Long-press em qualquer card da
  fila** reexibe o QR — cobre papel perdido e comboios (cada grupo tem
  seu token).

### Pendente validação

- [ ] E2E staging: gerar token real no tablet → abrir `/fila/<token>` no
  navegador → posição aparece e atualiza.

## GAP-5 — Restaurante/menu/bares/lojinhas (severidade: MÉDIA — cobertura parcial existe)

### O que JÁ existe

- `MenuComandaScreen` implementada e **já acessível a partir do
  CounterScreen** (`counter_screen.dart:334`) — comanda de itens de menu.
- `menu_items` com schema reparado nesta sessão + 6 itens seed no staging.
- `menu_orders`/`order_charge` PIX integrado (mesmo padrão da entrada).
- Tipos `loja`/`fazenda`/`chacaras` roteiam para CounterScreen.

### Os gaps reais

1. **Não há itens de menu cadastrados por atrativo** — o seed cobriu
   places, mas `menu_items` só tem 6 registros genéricos. Cadastro de
   cardápio é operação do gestor (existe tela?) — verificar fluxo.
2. **Bares e lojinhas de atrativo**: sem cadastro específico de produtos
   (água, cerveja, artesanato). Hoje usariam `menu_items` genéricos do
   place — funciona, mas depende de cadastro manual.
3. **Nenhum bar/lojinha real em dados públicos** da região — CADASTUR não
   registra esse recorte. Cadastro será sempre manual/presencial.
4. Integração comanda×entrada: turista que pagou entrada poderia ter
   comanda vinculada — nice-to-have, decisão de produto.

### Proposta (documentada — implementação depende de priorização)

- [ ] Verificar se existe UI de gestão de `menu_items` no app/gestor; se
  não, documentar cadastro via PocketBase admin como operação inicial.
- [ ] Seedar itens típicos demonstrativos (água, refrigerante, cerveja,
  almoço PF, artesanato) nos pilotos para demonstração de campo.
- [ ] (futuro) Vínculo comanda↔entrada — decisão de produto.

---

## Correções implementadas nesta sessão (para commit)

1. **GAP-1**: estágio de timeout explícito (verificar de novo / fechar
   com emissão automática) + aviso de segurança no estágio PIX.
2. **GAP-2/3**: menu de correção no counter via long-press — remover
   registro (auditado, `status: cancelled` + motivo em `notes`) e
   corrigir cidade/pessoas (cronologia intacta). Agregados excluem
   cancelados. 9 testes novos.
3. **GAP-4**: QR da fila na tela do tablet — automático sem impressora +
   long-press em qualquer card da fila.
4. Todos os diálogos novos com `barrierLabel` explícito (proteção PAY-8).
5. Suite 221/221 verde, analyze limpo, commit `7d0eb40` em develop.

## Pendências declaradas (não implementar sem decisão humana)

- Estorno de PIX pago (financeiro/produto).
- Fila em atrativos de contador (produto).
- Vínculo comanda↔entrada (produto).
- Histórico de cobranças no app (produto — mas provável próxima necessidade).

# RELATÓRIO DE PESQUISA — Conta Unificada (Comanda/Quarto) para Pousada+Restaurante — Jalapão Monitor

**Data:** 2026-12-07 · **Método:** pesquisa web (sites de pousadas/agências Jalapão, vendors de PMS/PDV hoteleiros, blogs de viagem, guias de gestão de fiado/comanda) + leitura dos contratos e pesquisa de campo já existentes no repositório (`RELATOS-DINAMICAS-JALAPAO.md`, `docs/contracts/*`). **Status:** `OBSERVED` para fatos citados com fonte; `INFERRED` onde assinalado.

---

## 1. COMO SE PAGA HOJE nas pousadas do Jalapão

### 1.1 Reserva direta (turista sem agência)

- **Sinal de 30–50% via PIX/depósito é o padrão nacional de reserva direta.** O blog Hospedagem Direta descreve o fluxo WhatsApp → PIX → voucher: "confira se o favorecido no Pix corresponde ao CNPJ oficial". O doc de campo do próprio repo registra: "Confirmação = sinal via Pix/depósito; cancelamento informal: 72h+ grátis, dentro cobra 1ª diária, no-show cobra tudo" (RELATOS §2).
- **Check-in ~14h / check-out ~11h–12h** — Pousada Cristal (Mateiros): "check-in a partir das 14h… check-out até as 12h" e pagamento "por PIX, em espécie ou por depósito bancário". Regimento da Pousada São Félix: saída até 17h = 50% de diária; recepção 6h–23h.
- **Refeições: café da manhã quase sempre incluso; jantar é separado ou por pacote.** TripMundão: "A maioria das pousadas de Mateiros serve refeições incluídas ou semi-incluídas… almoço e jantar dependem do pacote escolhido ou de combinação prévia". Exemplo real: Pousada Panela de Ferro (Mateiros) inclui só café; Águas do Jalapão inclui jantar+café.

### 1.2 Turista de agência ("incluso no pacote")

- **Dominante:** a maioria dos turistas chega por expedição tudo-incluso. Jalapão 4x4: pacote 4d/3n R$ 2.900–3.050/pessoa com "hospedagem… refeições completas: café da manhã, almoço e jantar… taxas de entrada" — pagamento à agência: "30% de entrada e o restante quitado até a data da viagem", PIX/dinheiro à vista ou 10x cartão. Jalapão Goodvibes: "Entrada de 20% no ato da reserva… restante no dia da saída, PIX ou cartão até 8x".
- **A taxa municipal TTS é cobrada à parte, localmente** — R$ 30/pessoa "paga localmente" (jalapao4x4). Ou seja: mesmo no tudo-incluso existe cobrança local avulsa.
- **Extras continuam fora do pacote:** bebidas, opcionais (tirolesa R$ 70, drone R$ 50, quarto individual R$ 100/noite — jalapaogoodvibes). Estes são o mercado natural da comanda.

### 1.3 Restrição física do pagamento

- **Consenso dos guias:** "Leve dinheiro — a casa não aceita cartão" (Estadão sobre Águas do Jalapão); "alguns lugares não aceitam cartão de crédito/débito… sinais de internet nas pousadas são fracos" (jalapaooficial); "cartão e Pix nem sempre funcionam" (temaiseme).
- **Nuance importante:** o Wi-Fi existe nas pousadas (Starlink crescente — RELATOS §5 e premissa corrigida do mantenedor em `queue-notification.md` §5). O problema não é "PIX não aceito", é "PIX não completar na hora por instabilidade" — padrão idêntico documentado em Caraíva e Jericoacoara. **Implicação: dentro da pousada o turista está online — o gargalo é o acerto no checkout, não o consumo durante a estadia.**

**Resposta direta:** hoje convivem 4 regimes: (a) pacote agência — guia acerta em lote, turista não paga a pousada; (b) reserva direta — sinal 20–50% PIX antecipado + resto no check-in/checkout; (c) consumo avulso — dinheiro/PIX na hora; (d) "anota aí" informal para hóspede — sem evidência de comanda digital em nenhuma pousada do Jalapão (RELATOS §3: "nenhuma evidência de comanda digital ou impressão de pedido — operações familiares, pedido verbal/anotado").

---

## 2. COMANDA/FOLIO real — "room charge" em pousadas rurais brasileiras

### 2.1 O que os sistemas hoteleiros fazem (padrão de mercado)

| Vendor | Mecânica do folio |
|---|---|
| **AMSYS Pousada** | "O pedido feito no restaurante cai na conta do quarto… no checkout, o hóspede paga tudo de uma vez — sinal, parciais e checkout, tudo entrando no caixa do dia em que foi pago" |
| **Innhost (A&B)** | "Comanda por mesa ou por quarto, lançada no folio da estadia… divisão de conta entre os hóspedes… o hóspede pede pelo próprio celular" |
| **Erbon** | "Débito ao Quarto → localize o nome/UH do hóspede → os itens da comanda são transferidos para a conta corrente da reserva" |
| **EasyPousada** | "O consumo pode ser pago na hora ou lançado na conta do quarto — escolhe o destino: dinheiro, PIX, cartão ou conta da hospedagem" |
| **STRYK** | Verificação ANTES de lançar: hóspede fez check-in? tem flag "sem lançamentos"? limite de crédito? Cada talão carrega referência única |

### 2.2 Boas práticas convergentes

- **Três pilares do controle de consumo** (Hotelar): cadastro padronizado (SKU/preço), fluxo de lançamento (quem lança, quando, como valida — sem papel solto), conferência/cobrança (auditoria diária + extrato claro).
- **Extrato transparente resolve disputa:** descrição por item, data/hora, ponto de venda.
- **Auditoria noturna diária:** confere consumos pendentes e divergências — análogo ao nosso `daily_close` + `close_divergence` (GH-88).

### 2.3 Problemas comuns documentados

- **Lançamento no folio errado** é o erro clássico: "custo de restaurante registado num número de quarto que já fez check-out ou num hóspede com nome semelhante" (HostPMS).
- **Taxonomia das disputas no checkout** (Inn Restaurant): hóspede não lembra do consumo; consumo foi de acompanhante; valor não coincide; cargo de outro quarto; cargo de não-hóspede que disse número alheio. Os dois últimos são eliminados por "verificação contra o folio no momento do consumo".
- **Protocolo de disputa:** parar e ouvir, abrir o folio linha a linha, autoridade de estorno até limiar sem gerente (Stayntouch).
- **Fiado/caderneta** (prima pobre do folio): riscos = legibilidade, perda física, "já paguei", invisibilidade do total a receber. Remédio: conta do cliente com saldo, limite por cliente, prazo de acerto fixo, baixa parcial "o pagamento entra no caixa do dia na forma de pagamento recebida" (Menui; Enforna; Taiq).

**Síntese:** a mecânica que funciona = verificação de elegibilidade no ato do lançamento (check-in feito + conta aberta + limite), referência única por lançamento, extrato itemizado legível, disputa resolvida com evidência + autoridade de estorno. O modo Jalapão adiciona: **o lançamento tem que funcionar offline no tablet** e a conta precisa tolerar checkout de madrugada (recepção 6h–23h, saídas às 7h–8h dos roteiros — check-out de Ponte Alta "por volta das 8h", jalapao4x4).

---

## 3. PEDIDOS VIA DISPOSITIVO — como o restaurante da pousada opera

### 3.1 O modelo real do Jalapão: jantar encomendado com cutoff

- **Jantar é ENCOMENDADO até ~16h** (regimento Pousada São Félix; Por Enquanto idem; RELATOS §2/§3). Por Enquanto: "alimentação só por agendamento". Vários restaurantes de atrativo "só cozinham sob encomenda para grupos".
- **Cardápio fixo do dia, não à la carte:** bufê self-service preço fechado R$ 20–60; "comida da vovó"; cozinha das vilas fecha ~14h e nada abre à noite (TripMundão). Modelo análogo documentado (A Casa de Cima, GO): menu para conhecimento antecipado, cozinha só para hóspedes, almoço pré-acertado até 15h, taxa extra após 17h.
- **O dado crítico para a cozinha não é "o pedido" — é o COVERS (quantos jantares preparar).** O cutoff existe porque a cozinha compra/prepara por cabeça. Um sistema que entrega "37 jantares confirmados às 16h02" já vale o investimento.

### 3.2 QR/pedido pelo celular — o que funciona e onde quebra

- **Fluxo canônico:** QR da mesa → cardápio já sabe a mesa → monta pedido → cozinha (comanda impressa ou KDS) → conta fecha na mesa com divisão.
- **Causas de falha** (PedePro, 7 pontos): Wi-Fi fraco é a nº 1; QR ilegível; página >3s; cadastro antes do menu mata adesão; **fallback obrigatório: "o garçom continua atendendo — QR é canal a mais, nunca o único"**.
- **Para pousada vale o modo "sem login, página para celular, QR da mesa/quarto/balcão"** (Innhost). No Jalapão o turista está no Wi-Fi da pousada à noite — o pedido via celular é viável *dentro* da pousada; na estrada não interessa.

---

## 4. GRUPOS E GUIAS — a mecânica do "guia acerta em lote"

- **Conta corrente / faturamento é o padrão indústria:** "a agência receptiva opera o serviço… não há pagamento na hora: há um saldo que se acumula durante o mês e se liquida depois, contra nota ou transferência" — com **limite de crédito** travando novas reservas (viajalo). Aynex: comissões e "relatórios para acerto semanal ou mensal".
- **Distinção operacional chave:** "agências que vão pagar faturado é uma coisa. Mas de turista precisa receber antes que vá embora" (sistematurismoreceptivo). Pousadas também recebem **comissão ~20%** quando vendem passeio — conta corrente bidirecional.
- **Condições típicas hotel↔agência:** sinal + saldo antes da chegada; receptivo local pago antes ou na chegada.
- **No Jalapão:** o grupo de agência é fechado (~9,1 pax medidos no Beija-Flor; quartos duplos/triplos/quádruplos compartilhados "do mesmo grupo" — jalapaooficial). Refeição já contratada — "o grupo chega e come, não pede à la carte" (RELATOS §3). A pousada recebe da agência por voucher/agendamento — liquidação semanal/mensal por lote, não por pessoa.
- **Rateio entre hóspedes:** divisão de conta é feature dos PMS (Innhost "divisão de conta"; Zuper "divide se quiser"). Em quartos compartilhados de grupo, o split por subconta de hóspede é o caso de uso real (bebidas e extras de cada um vs. diária/jantar do grupo).

---

## 5. IMPLICAÇÕES DE PRODUTO

1. **`conta_unificada` = entidade "folio" vinculada à reserva/estadia (`res_*`), não ao turista.** A reserva já existe (`reservations` — `reserva→no_local→concluida`; `lib/providers/place_provider.dart:680-760`); o folio nasce no check-in (`no_local`) e morre no acerto do checkout. `payment.linked_ref` já prevê `res_*` quando reserva tiver tipo próprio (`payment-print-events.md` §2 — GAP reservation_event a resolver em RES-01).
2. **Subcontas: por-quarto (default) + por-hóspede (split de extras) + por-grupo/agência (pai).** Modelo mínimo: `folio` por estadia com `subfolio` opcional por hóspede/acompanhante; conta-agência é um folio **de outro tipo** (`kind=agency`, mensal, liquidado em lote) — não subconta.
3. **Charge ≠ payment.** Lançamento de consumo é débito (`charge`); acerto é `payment` existente (GH-86) com `linked_ref=fol_*` e `method_ref` do catálogo (GH-89). **Pagamento misto é natural:** um folio liquida com N payments (parte dinheiro + parte PIX + resto `agency_invoice` deferred).
4. **"Conta agência" já existe como método:** `kind=agency_invoice`, `settlement=deferred`, `accepts_channel=["agency"]` (payment-methods-config.md §3/§7 seed `conta_agencia`). O folio da agência agrega charges de N estadias → settlement mensal/semanal em lote = um `payment` por período. Limite de crédito configurável por agência (prática da conta corrente).
5. **Elegibilidade no ato do lançamento (anti-erro-clássico):** lançar charge exige folio `open` + estadia `no_local` — bloqueia "quarto que já fez checkout" (HostPMS) e "número de quarto alheio" (Inn Restaurant). Confirmação por seleção da estadia na tela (não digitação de número de quarto).
6. **Pedido de jantar = `charge` pré-datada com cutoff, não comanda à la carte.** O modo dominante é cardápio fixo do dia: o turista confirma "jantar ×N pax" até o cutoff (configurável por `place_id`, default 16h — evidência regimento São Félix/Por Enquanto). Saída para cozinha: **contagem de covers por janela** + lista de pedidos, imprimível via PRN-01.
7. **Pedido pelo celular do turista via a mesma página pública do Hub:** hoje `/fila/[token]` (QUEUE-01) é projeção sanitizada de fila. Para pousada, rotear `/conta/<token>` (ou estender `/fila` por tipo de local): cardápio do dia, "confirmar jantar até 16h", extrato do próprio folio. Token opaco por estadia (mesmo padrão `queue_token` de `queue-notification.md` §2 — alta entropia, sem PII). **Fallback não-negociável:** lançamento pelo operador no tablet permanece o caminho principal.
8. **Impressão (PRN-01):** dois documentos — **extrato/conferência do folio** no checkout (documento operacional não-fiscal, mesma regra `receipt.md` "DOCUMENTO OPERACIONAL — SEM VALOR FISCAL") e **comanda de cozinha** (lista de covers/pedidos no cutoff). `document_kind` precisa de novo valor (ex.: `folio_statement`, `kitchen_order`) — hoje enum é `receipt|queue_ticket|voucher` (payment-print-events.md §3).
9. **Fechamento diário (GH-88) integra por payments, não por charges:** `daily_close.totals.payments` já agrega `settled_cents` por `method_ref`/`channel` — cobranças de folio entram quando `payment.settle` ocorre. Charges `posted` sem settlement precisam de finding novo (`open_folio` — análogo a `open_payment`) e `close_divergence.kind` para "conta fechada sem cobrar" (guest foi embora — risco real de saída 7h–8h).
10. **Checkout de madrugada / recepção fechada:** o regime 6h–23h + saídas 7h30 criam a janela de risco. Mitigação: **pré-fechamento na véspera** (extrato emitido à noite, acerto parcial, saldo residual na saída), flag `checkout_early`, e regra de negócio: folio de agência não precisa de acerto no checkout (vai p/ lote mensal) — folio walk-in exige `payment.settled` antes do `check_out` ou divergência declarada.
11. **Disputa no checkout:** extrato itemizado (item/hora/ponto/`actor_id`) + autoridade de estorno por papel (operador até limiar; acima, gerente). Mapeia para `charge.void` + `payment.refund` existentes — estorno é evento compensatório, série imutável (GH-86 §7).
12. **PIX não-confirmado ≠ bloqueio:** `payment` fica `authorized` (deferred) e o checkout pode prosseguir com `open_payment` registrado — o hóspede não fica refém do sinal na recepção; a confirmação entra depois (`payment.settle` perfil a) ou vira divergência/`void`.
13. **Zero-PII:** `ticket_label`/`group_label` proíbem nome de turista (receipt.md §2, queue-visit.md §2.1); folio usa `room_label`/código de estadia (`H-###`), `guest_name` da reserva legada fica só no stream operacional — projeção pública `/conta` por token opaco.

---

## 6. SPEC-SEED M3-CONTA — Conta Unificada (folio) pousada+restaurante

> Semente de especificação — a detalhar em issue própria após RES-01 fechar o GAP `reservation_event`. Convenções herdadas: envelope de `monitoring-session.md`, refs opacos propostos pelo cliente (F4), série imutável + `*.corrected`, `server_timestamp` único, projeções por audiência (operacional/pesquisa/pública).

### 6.1 Entidades

| Entidade | `entity_id` | Papel | Estados |
|---|---|---|---|
| **`guest_folio`** | `fol_*` | Conta unificada de uma estadia (1:1 com `res_*` ao check-in) ou conta de agência (`kind=agency`, 1:N estadias) | `open` → `settled` (saldo=0 via payments) \| `closed_unpaid` (hóspede saiu devendo — divergência) \| `transferred` (movido p/ folio de agência) |
| **`folio_charge`** | `chg_*` | Lançamento de consumo: `kind` = `dinner` \| `lunch` \| `breakfast` \| `lodging` \| `service` \| `product` \| `fee`; `qty`, `amount_cents`, `subfolio_ref` (hóspede) opcional, `source` = `app_tablet` \| `tourist_qr` \| `kitchen`, `order_cutoff` aplicável a refeições | `posted` \| `voided` (com `reason`) — correção via `charge.corrected` |
| **`folio_settlement`** | derivado | **Não é entidade nova** — é o conjunto de `payment` (GH-86) com `linked_ref=fol_*`; pagamento misto = N payments (cash + pix + agency_invoice); agência: `payment.channel=agency`, `method_ref` `kind=agency_invoice` `deferred` → acerto em lote por período | ciclo `payment.*` existente |
| **`meal_order`** (opcional, fino) | `ord_*` | Pedido de refeição do dia: `covers` (nº pax), `service_date`, `cutoff_at`, `state` = `placed` \| `confirmed` \| `cancelled` \| `fulfilled`; gera `folio_charge` ao `fulfilled` | máquina própria; deadline configurável por `place_id` (default 16:00 BRT) |

**Chaves naturais:** `folio` por `(reservation_ref)` walk-in; `(agency_ref, period)` p/ conta agência. `charge_ref`/`payment_ref` propostos pelo cliente (idempotência F3/F4). Saldo = Σ`charge.posted` − Σ`payment.settled` (derivado, nunca digitado — mesmo princípio do `daily_close`).

### 6.2 Comandos (família `folio.*` / `charge.*` / `order.*`)

- `folio.open` (no `check_in` da reserva — pode ser cascata), `folio.close` (tentativa de acerto; exige saldo 0 ou `reason`+`close_unpaid`), `folio.transfer` (walk-in → conta agência, papel gerente), `folio.correct`
- `charge.post` (operador ou cascata de `order.fulfilled`; valida folio `open` + estadia `no_local` → rejeita `FOLIO_NOT_OPEN`/`STAY_NOT_IN_HOUSE`), `charge.void` (`reason`, papel conforme limiar de estorno), `charge.correct`
- `order.place` (tablet ou `/conta/<token>` turista — `source=tourist_qr`), `order.confirm`, `order.cancel`, `order.fulfill` → emite `charge.posted` em cascata
- Pagamento: **reutiliza `payment.authorize/settle/refund/void/correct`** com `linked_ref=fol_*` — zero comando novo; `payment_method` catálogo existente cobre `conta_agencia`

### 6.3 Telas

**Operador (tablet, offline-first):**
1. **Folios abertos** — lista de estadias `no_local` com saldo, subcontas por hóspede; lançamento rápido de consumo (catálogo de itens `kind`+preço do dia) em ≤3 toques.
2. **Extrato da conta** — item/hora/origem; ações: estornar (limiar), ratear entre subcontas, transferir p/ agência, pré-fechar.
3. **Checkout com acerto** — saldo, seletor de método (catálogo do empreendimento), pagamento misto (N payments), emissão de extrato impresso; `checkout_early` se recepção fechada → vira `close_unpaid`+divergência ou `transfer` agência.
4. **Cutoff do jantar** — contagem regressiva, covers confirmados, botão "imprimir comanda cozinha" às 16h.

**Turista (Hub, `/conta/<token>` — mesmo padrão `/fila`):** cardápio do dia + "confirmar jantar (até 16h)" com pax; extrato do próprio folio (sanitizado); estado do pedido. Zero login, zero PII, token opaco por estadia — emitido no check-in e impresso no recibo de check-in (QR via PRN-01).

**Cozinha:** tela/impresso de covers por serviço (almoço/jantar) com horário do cutoff.

### 6.4 Integrações

| Integração | Como |
|---|---|
| Reserva (RES-01) | `folio` 1:1 com `res_*` `no_local`; depende de `reservation_event` canônico (GAP §5 taxonomia) |
| Comanda/pedido | `order.fulfilled` → `charge.posted` cascata (mesmo padrão `receipt.issue` → `print.requested`) |
| Impressão (PRN-01) | novos `document_kind`: `folio_statement` (checkout), `kitchen_order` (cutoff 16h) + `order_ticket` opcional; `print_job` existente |
| Fechamento (GH-88) | `totals.payments` cobre settlements; **novos findings:** `open_folio` (charge posted sem folio settled na janela), `folio_unpaid_exit`; `close_divergence.kind` novo `unrecorded_charge`/`folio_writeoff` |
| Agência | `payment_method` `agency_invoice` + folio `kind=agency` agregando estadias → settlement em lote; limite de crédito como config do empreendimento |

### 6.5 Aceite testável (draft)

1. Walk-in: `check_in` → `folio.open`; `charge.post` jantar ×2 + produto → saldo correto; `payment.settle` misto (dinheiro+PIX) → `folio.settled`; extrato impresso em fake adapter.
2. Reserva agência: check-in grupo 9 pax → charges do jantar contratado vão ao folio `kind=agency` (não ao hóspede); extras (bebida) em subconta do hóspede → acerto PIX no checkout; fim do período → settlement em lote = 1 `payment` `channel=agency`.
3. Cutoff: `order.place` via `/conta` até 16h00 → `confirmed`; às 16h01 → rejeita `ORDER_CUTOFF_PASSED`; cozinha vê covers confirmados.
4. Checkout madrugada com saldo → `folio.close` rejeita ou gera `closed_unpaid` + `close_divergence`; finding `open_folio` no `daily_close` do dia.
5. Offline: charge+payment emitidos sem rede reconciliam F4 no sync (refs cliente); duplicidade = `duplicate`, não charge dobrado.
6. Lançamento em folio `closed`/`settled` ou estadia `concluida` → `FOLIO_NOT_OPEN`/`STAY_NOT_IN_HOUSE` (409).
7. Extrato público `/conta/<token>` expõe só itens do próprio folio — zero PII de outros hóspedes.

---

## Fontes principais

**Pagamento no Jalapão:** pousadacristaljalapao.com.br · jalapao4x4.com.br · jalapaogoodvibes.com.br · jadepelomundo.com · tripmundao.com/jalapao · estadao.com.br (Águas do Jalapão) · jalapaooficial.com.br · temaiseme.com.br · hospedagemdireta.com.br
**Folio/room charge:** amsys.com.br · innhost.com.br · staystryk.com · hotelar.com · hostpms.com · inn-restaurant.com · stayntouch.com · pousada.easyaplicativos.com · academy.erbonhospitality.com
**Fiado/comanda:** enforna.com · menui.com.br · taiq.app · garxom.com.br
**QR/dispositivo:** zuper.delivery · pedepro.com · alacarteapp.com.br · acasadecima.com.br
**Agência/lote:** viajalo.ar · sistematurismoreceptivo.com · aynex.com.br · agente-pro.com
**Repo (âncoras locais):** `docs/research/RELATOS-DINAMICAS-JALAPAO.md` · `docs/contracts/{daily-close,payment-print-events,payment-methods-config,receipt,queue-visit,queue-notification}.md` · `docs/contracts/events/README.md` (GAP reservation_event) · `FILA-AUTO-DESENVOLVIMENTO.md` · `lib/models/reservation.dart`, `lib/providers/place_provider.dart:680-779` · `hub/src/app/fila/`

## Lacunas honestas

- **Nenhuma fonte descreve conta unificada em operação real numa pousada do Jalapão** — tudo indica verbal/papel; o desenho acima transpõe padrão PMS/PDV + práticas de fiado para o contexto observado.
- Prazo exato de liquidação agência↔pousada no Jalapão não observado diretamente (conta corrente mensal é o padrão setorial; acerto semanal/mensal citado por vendors de receptivo).
- Se a página pública de pedido deve ser `/conta` separada ou extensão de `/fila` é decisão de produto — recomenda-se `/conta` por escopo de token diferente (fila = grupo/atraativo; conta = estadia/pousada).

# Relatório de Pesquisa — Canal de Ofertas Espontâneas no Jalapão ("Avisos do Dia")

**Data:** 2026-12-07 · **Produto:** Jalapão Monitor (offline-first, tablets + PocketBase + Hub Next.js)
**Escopo:** lacuna identificada pelo mantenedor — donos de atrativo/pousada não têm canal para ofertar atividades espontâneas ("hoje tem almoço na Pousada Jatobá", "amanhã sai boia-cross da Pousada Recanto Feliz"), agravada na baixa temporada (nov–abr).
**Método:** pesquisa documental web (blogs de viagem, relatos de mochileiros, portarias Naturatins/SEMTUR, noticiário G1/SECOM-TO, sites de pousadas e agências) + leitura dos contratos e pesquisa de campo já existentes no repo (`RELATOS-DINAMICAS-JALAPAO.md`, `docs/contracts/public-place-content.md`, `docs/contracts/queue-notification.md`).

---

## 1. CANAIS ATUAIS — como se divulga "o que tem hoje"

**Resposta curta: não existe sistema centralizado de ofertas.** O que existe:

### 1.1 WhatsApp é o canal universal — mas é bilateral, não broadcast

- **Reservas de pousada são quase 100% por WhatsApp.** Sites das pousadas exibem "Reservas via WhatsApp" como canal primário: Pousada São Félix ("(63) 9 9995-1019 — Reservas via whatsaap"), Pousada Portal do Jalapão ("reservas devem ser feitas com antecedência pelo telefone ou WhatsApp"), Fervedouro Bela Vista ("O jeito mais rápido é o WhatsApp"), Pousada Santa Helena, Beira da Mata.
- **Agências centralizam tudo no WhatsApp do guia/dono**: Tour Jalapão, Diego Tour, Veredas do Jalapão ("Atendimento humano por WhatsApp").
- **Instagram é vitrine estática, não canal do dia**: pousadas mantêm perfis ativos (@pousadaaguasdojalapao — 56,4 mil seguidores; @fervedouroepousadajatoba — 9,9 mil; @fervedourobelavista) mas o CTA é sempre "faça reserva no WhatsApp". Nenhuma evidência de stories/feed como mecanismo de oferta do dia — alcance depende de seguidor, e o turista dentro do parque frequentemente está sem sinal.

### 1.2 O único sistema centralizado existente — e o que ele NÃO faz

- **Voucher Único SEMTUR/Naturatins** (desde set/2022): bilhete digital **gratuito e obrigatório** para atrativos do PEJ (Dunas, Serra do Espírito Santo), emitido **somente por agências, guias e condutores cadastrados** — *"não existe um campo para o turista que viaja sem o auxílio de uma agência"* (G1). É controle de fluxo de entrada, não canal comercial.
- **Ecó Açu (voucherturistico.com.br)**: sistema regional de voucher turístico; sem evidência de feed de ofertas (RELATOS §6).
- **Boca-a-boca físico**: o "canal" real do que existe hoje é o funcionário do fervedouro ("fiscal"), a guarita, placa na portaria e a conversa guia↔proprietário. O relato de campo já compilado no repo confirma: controle de fila é *verbal*, feito pelo funcionário da propriedade + guias que se conhecem (RELATOS §1.1).

> **Lacuna confirmada:** nenhum canal permite ao dono de pousada/restaurante/fervedouro anunciar espontaneamente "hoje tem X" para turistas que estão circulando no território. A informação flui apenas guia→guia (rádio/WhatsApp) ou cara-a-cara na portaria.

---

## 2. BAIXA TEMPORADA (nov–abr) — o que realmente acontece

### 2.1 A temporada não "fecha" oficialmente — murcha fisicamente

- **Estação chuvosa: outubro–abril** (auge **dez–mar**, >200 mm/mês em Mateiros). Maio–setembro é a seca/alta temporada; julho é o pico absoluto.
- **O parque não fecha**, mas o acesso degrada: estradas de terra/areia viram atoleiros *mesmo para 4×4*; trilhas como a da Serra do Espírito Santo podem ser interditadas por segurança; fervedouros ficam turvos após chuva forte.
- **Dado de queda de demanda:** o turismólogo Warley Rodrigues Araújo (dono de agência) declarou ao G1: *"mesmo na baixa temporada temos um menor fluxo de turistas entrando, sendo 1/3 do que costuma entrar no período de alta temporada"* — **queda de ~66%**. Agências mantêm saídas semanais o ano todo e pacotes ficam mais baratos.
- Algumas agências **podem deixar de operar** na chuva (relato de blog de viagem); operadores "reduzem ou suspendem tours" (guia internacional).

### 2.2 Como o turista acha comida nessa época — o problema real

- **O modelo de alimentação é "cozinha sob demanda"**: vários restaurantes de atrativo **só cozinham quando encomendado para grupos** — "alimentação por agendamento" (Fervedouro Por Enquanto; Fareja Viagens: *"muitos lugares só servem refeições quando solicitado para grupos"*). Na baixa temporada, sem grupos → sem cozinha aberta → o turista independente simplesmente **não acha comida**.
- **Nas vilas, a cozinha fecha ~14h** e quase nada abre à noite (TripMundão; Jericar). Restaurantes de Mateiros "abrem, fecham e mudam de gestão com frequência que torna lista de nomes inútil em poucos meses".
- **Jantar de pousada é encomendado até ~16h** (regimento Pousada São Félix — registrado em RELATOS §2). Externo nem sempre é aceito no jantar em julho; na baixa, pousada com poucos hóspedes só cozinha se souber que virá gente.
- **Recomendação padrão dos guias de viagem**: levar lanche/mantimentos de Palmas porque "encontrar comida disponível não é garantido" — a falha de descoberta é tratada como fato do destino.

### 2.3 Volumes oficiais (contexto de sazonalidade)

| Período | Visitantes PEJ |
|---|---|
| 2022 | 47.871 |
| 2023 | 53.966 |
| 2024 | 43.131 |
| 2025 | **50.302** (+16,63%) |

- Pico em julho; cotas diárias: Dunas 600/dia (200 manhã + 400 tarde), Serra do Espírito Santo 250/dia (IN 02/2024). 1º semestre 2024: 19.851 turistas (98,8% brasileiros; 42,8% sudeste).

> **Insight de produto:** na baixa temporada o problema se inverte — não é fila, é **descoberta**. O dono cozinha/abre atividade *se souber que há demanda*; o turista procura comida *sem saber quem está servindo*. É um problema clássico de matching espontâneo — exatamente a lacuna relatada pelo mantenedor.

---

## 3. BOIA-CROSS, RAFTING E ATIVIDADES — como são vendidas hoje

| Atividade | Onde | Preço típico | Quem organiza/vende |
|---|---|---|---|
| **Boia-cross** | Prainha do Rio Novo; Rio Soninho; Fervedouro Jatobá | **R$ 50/pax** | Próprio atrativo/pousada + vendido como opcional da expedição |
| **Rafting** | Rio Novo | **R$ 200/pax** | Agência como opcional do roteiro |
| **Trilha nascer do sol** | Morro do Sereno / Jacurutu (saída 4h) | **R$ 180/pax** | Agência/pousada |
| **Tirolesa + barco transparente** | Lagoa do Japonês | **R$ 150/pax** | Operador local do atrativo |
| **Quadriciclo** | Fervedouro Jatobá | sob consulta | Pousada/atrativo |
| **Fervedouro noturno** | Bela Vista (18h–8h hóspedes), Por Enquanto (18–22h/6–8h), Jatobá | incluso p/ hóspede ou ingresso | Proprietário |
| **Vivência quilombola + almoço típico** | Comunidade Rio Novo | incluído em pacote | Comunidade (associação) + agência |
| **Artesanato capim dourado** | Mumbuca, cabana da Jane | — | Associações comunitárias |
| **Cavalgada** | São Félix | — | Pousada/local |

**Modelo de venda observado:** os opcionais são listados no site da agência *"cobrados à parte e sujeitos à disponibilidade, condições climáticas e operação local"*. O guia vende/confirma no dia; ou o atrativo vende direto na portaria. **Não há descoberta pelo turista** — ele só sabe que existe boia-cross se o guia oferecer ou se passar pelo lugar.

- **Eventos:** Festa da Colheita do Capim Dourado (Mumbuca, setembro, XVIII edição em 2026) — *"maior evento festivo da região"*, com feirinha gastronômica aberta diariamente, cavalgada, shows. É o exemplo existente de "oferta" que hoje depende 100% de divulgação prévia por imprensa/associação.

---

## 4. GUIAS COMO CANAL — evidência de que são o hub de distribuição

1. **Intermediação é obrigatória por lei**: voucher PEJ só emitido por agência/guia; turista particular *precisa* contratar associação/cooperativa credenciada (IN 010/2023); em Mateiros, condutor local é **obrigatório em todos os atrativos** (Lei 174/2019 — RELATOS §4).
2. **O guia decide onde o grupo come**: *"os restaurantes já estarão escolhidos (e quase sempre já incluídos no pacote) e normalmente não há outras opções"* (Melhores Destinos); *"onde comer no Jalapão vai depender muito de onde o guia irá te levar"* (A Bela e o Bigode); *"o turista come igual ao guia — quando vários carros de expedição estão parados na frente do mesmo lugar, você encontrou o melhor da faixa"* (TripMundão).
3. **Guias já operam uma rede de informação informal**: trocam intel de filas por rádio/WhatsApp e **reordenam roteiros em tempo real** — guia que não otimiza é criticado em reviews ("pega todas as atrações lotadas"); guia que otimiza é elogiado (RELATOS §4, síntese #14).
4. **O guia vende os opcionais**: boia-cross/rafting/trilha são ofertados pela agência durante a expedição; o turista não procura — é abordado.
5. **Guia é ator operacional da fila**: informa o grupo, gerencia a vez informal, negocia tempo extra entre si (RELATOS §1.1).

> **Conclusão:** qualquer módulo "Avisos do Dia" que **não sirva o guia como consumidor primário** reproduz o erro de tentar alcançar o turista diretamente num território onde ~85% chegam por agência e o roteiro do dia é decidido pelo condutor. O papel `agencia_guia` já existe na matriz (`users.role`, `ACCESS_MATRIX.md`).

---

## 5. IMPLICAÇÕES DE PRODUTO

1. **Oferta ≠ aviso operacional.** O contrato `public-place-content.md` já define `place_notice` (info/warning/suspension/closure — "fecha amanhã", "trilha interditada"). A oferta espontânea ("hoje tem almoço", "boia-cross sai 14h") é **comercial e convida ação** — merece entidade própria (`place_offer`) que *reusa* a mesma máquina de estados/verificação, não um `kind` a mais no notice. Misturar almoço com "trilha interditada" polui a semântica do bloco `notices` e quebra a regra "todo campo classificado".

2. **Quem publica: o dono/operador no tablet, não o gestor no Hub.** A oferta nasce na cozinha/portaria — o tablet do atrativo já está lá, offline-first, com outbox. O `operador` publica com `source_role=operador` (vai a `pending_verification`); `gerente` do empreendimento publica no Hub; `coordenador` publica territorial (ex.: Festa da Colheita) nascendo `published` — mesma política já especificada em `notice.publish` (§12.3 do contrato). Publicação deve ser **≤3 toques** (template + validade + confirmar) — o operador de campo não redige texto longo.

3. **Superfícies públicas já existem — plugar, não criar:**
   - `/fila/<token>` (PWA do turista no Wi-Fi do atrativo): slot "Avisos do dia" abaixo da posição na fila — o turista esperando é a audiência cativa perfeita.
   - `/tv` (telão do atrativo): rotação de ofertas junto à fila.
   - Hub público agregado (`/api/fila/locais` já lista atrativos) → futuro feed territorial.
   - **Feed do guia** (`role=agencia_guia`, agregado): a alavanca maior — guia consulta de manhã na vila (onde há sinal) e monta o roteiro. É o canal que alcança quem está *fora* do Wi-Fi do atrativo: o guia **é** o broadcast.
   - WhatsApp opt-in pós-visita: já previsto como fase 2 em `queue-notification.md` §5. Ofertas são o conteúdo natural desse canal — mas exigem **opt-in explícito** (LGPD) capturado na página `/fila` ou no check-out.

4. **Expiração automática é requisito nº 1.** Oferta do dia que não expira é desinformação ("desatualizado desde HH:MM" já é padrão do contrato via `stale_after`). Default `valid_to` = fim do dia operacional BRT (armazenado UTC — ver `docs/TIMEZONE_POLICY.md`); categorias curtas (`almoço hoje` expira ~15h; `atividade amanhã` expira no horário de saída). A projeção nunca exibe vencido — mesma regra P8 do contrato.

5. **Alcance fora do Wi-Fi do atrativo:** atrativos têm Wi-Fi (Starlink), **a estrada não tem sinal**. O turista fora do atrativo é alcançado por: (a) guia/agência (canal dominante), (b) telões/vilas em Ponte Alta/Mateiros/São Félix, (c) WhatsApp opt-in quando ele passa por sinal (vilas), (d) PWA cache-first que retém ofertas vistas. **Não prometer push na estrada.**

6. **LGPD/zero-PII por construção:** oferta é dado *organizacional* (`publico`), nunca pessoal — mesmo padrão do bloco `services` (§10: `validated ∧ interest_gate`, proibido telefone pessoal em `link`). Opt-in de WhatsApp captura contato → classe `pii`, isolado, com base legal e expiração declaradas (RETENTION_POLICY). Oferta nunca carrega nome de guia/dono pessoa física.

7. **Verificação antes de projetar:** texto livre só vira `publico` após `verified` (regra P5). Para ofertas, sugerir relaxamento pragmático *a decidir*: templates estruturados (categoria + preço + horário + vagas, sem texto livre) podem nascer `published` como `origin=structured`, análogo a `rules[origin=limit]` — reduz latência de publicação para o caso "decidi fazer almoço às 10h". Texto livre mantém `pending_verification`. **Decisão de produto para o mantenedor.**

8. **Oferta na baixa temporada ≠ na alta:** na alta, oferta complementa fila ("enquanto espera, almoce aqui" — transforma a espera, dor nº 1). Na baixa, oferta **cria** o mercado ("se 4 pessoas confirmarem até 10h, sai boia-cross"). Considerar `requires_min_pax`/confirmação de interesse como fase 2 — o modelo "grupo mínimo não fechado" já é dor documentada (RELATOS §7, reclamação #10).

9. **Não virar vitrine não consentida nem recomendação automática:** só `places.status=active` publica; oferta exibe só o que o próprio empreendimento declarou; nenhum ranking/sugestão por IA (alinhado ao epic #7 e ao princípio "limite operacional ≠ capacidade ambiental" — aqui: "listar ≠ recomendar").

10. **Métrica embutida desde o dia 1:** registrar `offer_viewed` (agregado, anônimo) e `offer_acted` (turista chega e cita/código) — para o dono ver que vale a pena e para o Plano de Manejo medir ativação da economia local na baixa temporada.

---

## SPEC-SEED M1-AVISOS

> Semente de especificação — alinhada aos padrões de `docs/contracts/` (envelope `command-envelope.schema.json`, classes `publico`/`operacional`, máquina de verificação de `place_notice`). **Não implementada — nenhuma collection existente é alterada.** Naming sugerido `place_offer` para não colidir com `place_notice` já especificado.

### Entidades

**`place_offer`** (classe `operacional`; projeção `publico` no bloco `offers` do `public_place_profile`)

| Campo | Tipo | Notas |
|---|---|---|
| `offer_id` | `ofr_*` | opaco, server-side, nunca projetado |
| `place_id` | string | ref lógica a `places.id` (mesmo padrão de `place_visits`/`reservations`) |
| `category` | enum | `meal_today \| activity \| event \| day_use \| transport \| craft \| other` |
| `title` | string ≤80 | estruturado ou livre (livre → `pending_verification`) |
| `body` | string ≤280 | detalhe curto; livre → verificação |
| `price_text` | string ≤40 | opcional, ex.: "R$ 50/pessoa" |
| `valid_from` / `valid_to` | datetime UTC | **obrigatórios**; exibição em `America/Sao_Paulo`; `valid_to` default = fim do dia |
| `meeting_point` | string ≤80 | opcional ("portaria da pousada") |
| `max_pax` | int \| null | opcional — vagas |
| `contact_channel` | enum | `on_site \| whatsapp_business \| via_guide` — nunca telefone pessoal (P2/P7) |
| `broadcast_channels` | multi-enum | `fila_page \| tv \| hub_feed \| guide_feed \| whatsapp_optin` |
| `requires_min_pax` | int \| null | fase 2 — "sai se confirmar N pessoas" |
| `source_role` | enum | `operador \| gerente \| coordenador` |
| `state` | enum | `pending_verification \| published \| revoked \| expired` — mesma máquina de `place_notice` |
| `verification_status` | enum | `unverified \| verified` — regra P5 |
| `meta` | object | `source_role`, `updated_at`, `update_cadence=on_change`, `stale_after=valid_to` |

**`offer_subscriber`** (classe `pii` — isolada, opt-in WhatsApp pós-visita)

| Campo | Tipo | Notas |
|---|---|---|
| `subscriber_id` | `obs_*` | opaco |
| `contact` | string | telefone — `pii`, retention declarada, nunca em projeção pública |
| `consent_basis` | string | base legal + texto de consentimento exibido |
| `opt_in_at` / `opt_out_at` | datetime | revogação a qualquer momento |
| `interests` | multi-enum | categorias de oferta; `all` default |
| `region_scope` | enum | `place \| circuit \| territory` |

**`offer_event`** (append-only, telemetria anônima)

`offer_event { event: viewed|acted|broadcast_sent|broadcast_failed, offer_ref (opaco), channel, occurred_at, place_id, aggregate_only=true }` — sem PII, mesma classe dos eventos de fila.

### Telas/ações do operador (tablet, ≤3 toques, offline-outbox)

1. **Botão "Avisar hoje"** na home do atrativo → grade de templates: `Almoço hoje`, `Jantar hoje`, `Atividade`, `Evento`, `Day use`.
2. Template pré-preenche: `category`, `title` padrão editável, `valid_to` = 15h (almoço) ou fim do dia; campos opcionais: preço, vagas, ponto de encontro.
3. Confirmar → outbox → sync → `pending_verification|published` conforme papel/origem.
4. Ações: **revogar** ("acabou a comida"), **duplicar para amanhã**, listar avisos ativos do próprio local.

### Superfície pública

| Superfície | O que mostra |
|---|---|
| `/fila/<token>` | bloco "No Jalapão hoje": ofertas vigentes do próprio atrativo + do circuito, ordenadas por `valid_to` |
| `/tv` | rotação de até N ofertas vigentes entre quadros de fila |
| Hub público | feed territorial `GET /v1/public/offers?circuit=` — sem enumeração de atrativos sensíveis (anti-enumeração N9: só places `active` + `public_approved`) |
| Feed guia (`agencia_guia`) | mesma projeção agregada + filtro por circuito/data |
| WhatsApp opt-in | digest 1×/manhã BRT com ofertas do dia do circuito |

### Critérios de aceite testáveis

- [ ] `notice`-style machine: `operador` cria → `pending_verification` até `offer.correct verified` ou `coordinator` publica direto; `expired` automático em `valid_to` — **nunca** exibido vencido (P8).
- [ ] Publicação em ≤3 toques com template; funciona 100% offline (registro na outbox, `idempotency_key`).
- [ ] Projeção pública contém **somente** campos `publico` — sem `offer_id`, `contact` pessoal, `source_ref`.
- [ ] Opt-in WhatsApp exige consentimento explícito + `opt_out` funcional; `offer_subscriber` ausente de qualquer endpoint público.
- [ ] Oferta de `place.status ≠ active` ou `public_layer_visibility = blocked_private_residence` nunca projeta (P7-análogo).
- [ ] `guide_feed` retorna apenas agregados por circuito — sem PII de turista/dono.
- [ ] Horários armazenados UTC, exibidos BRT via `tz.ts` — caso de teste "oferta das 11h–14h" não vira 08h–11h.
- [ ] `offer_event` registrado por canal; relatório por atrativo/dia ("quantos viram/agiram").

---

## Fontes principais

- G1/voucher e regras: voucher obrigatório PEJ · IN Naturatins 010/2023 · gov.br/turismo regras Jalapão
- Baixa temporada: G1 19/01/2025 "Jalapão na chuva" · createtravel.tur.br · jericar.com.br · revistaoeste.com (jun/2026) · vaibora.com.br
- Comida/restaurantes: farejaviagens.com.br · guia.melhoresdestinos.com.br · tripmundao.com/jalapao · jericar.com.br · abelaeobigode.com.br · viagensecaminhos.com
- Atividades/preços: jalapao4x4.com.br · jalapao.net.br/boia-cross · fervedourojatoba.com.br · roteiro Scribd 4 dias
- Guias/agências: tourjalapao.com.br · roteiros.veredasdojalapao.com.br · diegotourjalapao.com.br · pacotesjalapao.com.br
- Canais/WhatsApp pousadas: fervedourobelavista.com.br/contato · pousadasaofelix.com.br · pousadasantahelenajalapao.com.br · beiradamatajalapao.com.br · ggnoticias.com.br
- Volumes oficiais: tocantinsturismo.com.br (2025: 50.302, +16,63%) · observatorio.turismo.to.gov.br · SETUR julho
- Eventos: Festa da Colheita SECOM-TO · folhadojalapao.com.br · portalnorte.com.br · soudepalmas.com.br
- Relatos independentes: mochileiros.com (sem carro/agência, sem guia) · indocileindizivel.blogspot.com
- Repo (âncoras internas): `docs/research/RELATOS-DINAMICAS-JALAPAO.md` · `docs/contracts/public-place-content.md` (`place_notice` §8, `services` §10, regras P1–P8) · `docs/contracts/queue-notification.md` · `docs/POCKETBASE_SCHEMA.md` (`users.role` inclui `agencia_guia`/`turista`/`display_tv`) · `hub/src/app/fila/[token]/page.tsx`, `hub/src/app/tv/page.tsx` · `docs/proposals/EPIC_DECOMPOSITION.md` (epic #7 M3 é o guarda-chuva natural)

---

## Decisões pendentes para o mantenedor — **TRAVADAS 2026-12-07**

- (a) oferta como `kind` de `place_notice` vs. entidade `place_offer` separada → **DECIDIDO: `place_offer` separada** (recomendação aceita);
- (b) templates estruturados nascerem `published` sem verificação → **DECIDIDO: sim, `origin=structured` nasce `published`; texto livre mantém `pending_verification`** (recomendação aceita);
- (c) prioridade do feed do guia vs. superfície `/fila` → **feed do guia é o canal dominante** (~85% chegam por agência) — prioridade igual, ambos na v1;
- (d) política de `offer_subscriber`/WhatsApp (LGPD) → **DECIDIDO: política genérica em `docs/security/OPTIN-COMUNICACAO-LGPD.md`** (DRAFT com CNPJ em abertura — consentimento art. 7º I, digest 1×/dia, revogação "SAIR", expiração 180d). Não é mais `HUMAN_GATE` para specs/implementação — só para ativação em produção.

## Ressalva de fonte

Dados de preço/prevalência são de blogs e sites de agências (2024–2026), não auditados em campo; recomenda-se validar 2–3 hipóteses centrais (boia-cross na pousada, almoço avulso na baixa, guia como primeiro consumidor) na próxima janela de campo.

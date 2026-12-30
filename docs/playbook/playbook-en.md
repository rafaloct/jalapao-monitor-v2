# Jalapão Monitor — Official Playbook

**Tourist-flow management and territorial planning where the internet does not reach**

`TRIOVIA · AUTHORS, INVESTORS AND PUBLIC MANAGEMENT · DECEMBER 2026`

> No contracted pilot, no citable client, no revenue. Mock/staging ≠ commercial operation. Real charging awaits TrioVia’s CNPJ → production Mercado Pago.


## 01 · THE PAIN — 10 a.m., at the edge of a fervedouro

A group of eight steps out of a 4x4 after hours on sand roads. The crystal spring over fine sand fits only a few bathers at a time, in short cycles — and three groups are already waiting in the sun, not knowing their queue position or how long is left. A few kilometres away, another fervedouro sits empty. Nobody knows: each attraction sees only its own gate.

That is the Jalapão’s core pain: real demand — 53,966 visitors in 2023 at Jalapão State Park (NERUDS) — on small-capacity sites, fragile ecosystems and poor connectivity. Tourists lose the day in the wrong queue, operators lose flow, communities lose income and public managers decide without data.

- Tourist: waiting with no forecast, frustration, a wasted day.
- Operator/guide: unfair queue, gate conflict, paper notebook.
- Territory: some sites overflow and degrade; others empty out.
- Public management: fees and rules without flow counting = blind policy.

![Queue with position, waiting time and forecast — real operator tablet screen.](assets/op-09-fila-3grupos.png)
*Queue with position, waiting time and forecast — real operator tablet screen.*

> **Small capacity is not a detail: it is the problem.**


## 02 · THE TERRITORY — Cerrado, veredas and a 158,970-hectare park

The Cerrado is a tropical savanna, biodiversity hotspot and Brazil’s “water tank”. Veredas — wet strips of buriti palms — have soil fragile to trampling. A fervedouro is a crystal spring over fine sand: few bathers, short cycles, a unique experience and a sensitive ecosystem at once.

Jalapão State Park (PEJ) covers 158,970 ha under Naturatins. Around it: dirt roads, 4x4s, traditional and quilombola communities, family lodges and local guides. Current quotas come from regulation: Jalapão Dunes, 600 people/day (200 morning · 400 afternoon; entry 06:00–10:00 and 14:00–17:30); Serra do Espírito Santo, 250/day (up to 15% unguided; 05:00–09:00 and 14:00–16:00) — Naturatins IN 02/2024, DOE-TO 6,574 of 21 May 2024. Private fervedouros and waterfalls follow each site’s environmental licence.

- Declared open gap: the Management Plan records no carrying-capacity study per attraction — without it, any quota is a guess.
- Near means road, not straight line: 5 km on the map can be 40 km of sand.
- In Mateiros, natural attractions require a guide, up to 10 people per professional.

![Manager territorial panel: occupancy and daily pressure by attraction type.](assets/x-08-gestor-territorio.png)
*Manager territorial panel: occupancy and daily pressure by attraction type.*

> **Sources: triovia.org/jalapao (quotas) · NERUDS (2023 visitors).**


## 03 · WHAT WAS TRIED — Two decades of attempts — and why they failed

NERUDS/UFT technical bulletins 01–05 document the sequence. In 2018 the paper voucher met operator resistance: manual control neither scales nor yields a time series. Decree 131/2019 mandated an offline system — never deployed: the norm recognised the problem, delivery never came. In 2021 the PPP was cancelled. In 2026 the TTS fee was enjoined, then reinstated — a fiscal instrument without flow counting stays blind.

The failure pattern is not lack of rules or intent. It is design that assumes what the territory does not have: stable internet, centralised ticketing, top-down adoption. International flow-management literature assumes sensors, Wi-Fi and turnstiles. Here there is an operator, a tablet, 4x4 groups and signal that comes and goes. Our guiding question: how much of that literature survives transfer to an offline territory?

- Paper (2018) → resistance, no time series.
- Offline decree not deployed (2019) → norm without delivery.
- PPP cancelled (2021) → model without local grounding.
- TTS enjoined/reinstated (2026) → fiscal without flow.

![Day records with filters — what paper never produced: an auditable series.](assets/op-20-registros.png)
*Day records with filters — what paper never produced: an auditable series.*

> **Source: NERUDS bulletins 01–05 (neruds.org).**


## 04 · DESIGN THINKING — Designing from the person at the gate

Design started from people, not technology. Empathy: the operator receiving groups in the sun, the guide deciding the itinerary, the family lodge closing accounts in a notebook, the tourist with no app and no sign-up, the community that can veto its own point on the map. Definition: count at the entrance, offline, with whoever is already there — and turn that single record into a fair queue, a wait forecast, redistribution and reporting.

Ideation under real constraint: poor connectivity is a design premise, not an exception. Prototyping on real tablets, on the bench and in the field. Testing where it matters: at the attraction, with no signal. Non-negotiable principles came out of that cycle: truly offline-first; the tourist is a quantity, not a registration; no public point without community approval (FPIC/CLPI); listing is not recommending; corrections always carry a reason and nothing is erased.

- Operator persona: one tap per group, queue and timer readable metres away.
- Tourist persona: QR on the phone, no app, no name, no tax ID.
- Manager persona: the whole territory in one panel, aggregated data.
- Community persona: prior approval and veto power (CLPI).

![Group in the water: queue, timer and occupancy — the gate screen.](assets/op-12-grupo-na-agua.png)
*Group in the water: queue, timer and occupancy — the gate screen.*

> **Design thinking here is not a workshop: field constraint turned into requirement.**


## 05 · THE SOLUTION — One entrance record feeds the whole territory

The post tablet — Flutter, offline-first — counts entries and exits, queue, reservations and the stay bill (folio), with no internet. When signal appears, PocketBase syncs: outbox, idempotency, sync-down between tablets at the same post and a “synced at HH:MM” indicator so the operator knows the age of their own data. Sync runs every 30 seconds when there is signal.

From that same record come: the manager’s web Hub (occupancy, territorial pressure, CSV export), public attraction pages, the queue QR on the tourist’s phone, the stay bill at /conta/<token> and the TV kiosk board. No public page shows visitor names or phone numbers; payment data only behind login.

- Offline-first tablet → outbox → PocketBase → Hub / QR / TV board / report.
- 2 real tablets validated on the bench (Galaxy Tab S4 and Redmi Pad 2).
- 34 public attraction pages live (12 Dec 2026).
- 4/4 services responding in the production check (19 Nov 2026).

![Territorial web panel — 13 Dec 2026 capture, triovia.org/jalapao.](assets/g-03-painel-web-ao-vivo.png)
*Territorial web panel — 13 Dec 2026 capture, triovia.org/jalapao.*

> **Source: triovia.org/jalapao §04 (evidence, dated and sourced).**


## 06 · THE JOURNEY — The same day, with the system at the gate

10 a.m.: the group of eight arrives by 4x4. The operator registers them on the tablet, offline, and the group gets a QR code. Three groups are queued; the phone shows position and forecast — waiting happens away from the water’s edge, in the shade, with information. The timer releases the water on the right cycle; exit is recorded; sync is opportunistic, when signal shows up.

On leaving, the system may suggest the next destination with space — only under the ecological lock (chapter 08). For the operator, the day closes itself: totals, groups, median stay and reasoned adjustments, ready for reporting. For the tourist the benefit is direct: less waiting in the sun, less frustration, more park in the same day.

- Arrival → offline registration → queue (QR) → water (timer) → exit → next destination with space.
- Waterfalls without queues use a tap counter: arrivals, spots and daily turnover.

![Queue QR on the tablet → position on the group’s phone, no app, no sign-up.](assets/op-05-qr-turista.png)
*Queue QR on the tablet → position on the group’s phone, no app, no sign-up.*

> **“Less time in line, more time in the Jalapão.” — triovia.org/jalapao**


## 07 · THE TV BOARD — Distributed kiosk board: the territory on the wall

The full-screen board (jalapao.triovia.org → “Reception board”, route /tv) is designed to live distributed across the territory: lodge reception, attraction gate, support point, association headquarters. Five rotating scenes — pressure, numbers, origin, flow and territory — show where there is space now, so the decision happens where the tourist is, not only on the manager’s panel.

Technical honesty: the board is NOT offline-first. It keeps the last synced snapshot and displays the age of the data on screen — no invented “real time” where there is no signal. Aggregates per attraction only, no personal data. And nobody is forced to install it: adoption is voluntary, because the value shows up for whoever adopts.

- Synced snapshot → 5 scenes → local decision, data age visible.
- No PII: aggregated occupancy and queue per attraction.
- Ordinary TV + full-screen browser: low entry cost.

![Kiosk board /tv — real system capture (hub/public/captacao).](assets/11_telao_recortado.png)
*Kiosk board /tv — real system capture (hub/public/captacao).*

> **Live board: jalapao.triovia.org**


## 08 · TERRITORIAL PLANNING — Bottom-up: whoever adopts becomes visible — and receives flow

We do not impose from above. Each attraction that adopts becomes visible — occupancy, queue, nearby alternative — and gains flow redistributed from whoever is full. Tourists gain predictable waiting. The territory gains, for the first time, data for territorial planning. The network grows by each node’s benefit, not by decree.

But redistribution without rules pushes people onto fragile springs and quilombola territory. Hence the ecological lock: the system only suggests a destination when (1) it is active and open today, (2) it has used under 80% of the day’s quota, (3) it has community approval where it is traditional territory and (4) it is within 60 minutes of 4x4 road. Listing is not recommending — and suggestions are spread out so as not to create a convoy to the same fervedouro.

Planning is federated, like the territory: COMURJA has gathered the region’s municipalities since April 2021, but each regulates its own way — Mateiros has voucher and TTS, Dianópolis its own voucher, Lizarda registration without a fee. The system separates data by municipality and applies each one’s rule: one panel, each municipality’s rule.

- Open today ✓ → quota <80% ✓ → CLPI ✓ → ≤60 min 4x4 ✓ → suggest.
- Territorial pressure visible before it becomes degradation.

![Attractions on the visitor’s phone: where there is space, in 4x4 minutes.](assets/atrativos-celular.jpg)
*Attractions on the visitor’s phone: where there is space, in 4x4 minutes.*

> **Source: triovia.org/jalapao §01 and §03 (ecological lock and COMURJA).**


## 09 · THE STAY BILL — Folio: ROI for whoever operates in the territory

The same infrastructure solves the lodge and restaurant’s daily pain: the stay bill (folio). Consumption posted by the operator, itemised statement, balance always derived from entries, full, partial or mixed settlement. The kitchen runs as a flow — order, confirm, serve, post. The guest follows at /conta/<token> and orders meals at server-side prices, with no personal data exposed.

ROI here belongs to the local operator — less notebook, less leakage, closing in minutes — and that is what sustains bottom-up adoption: the tool pays for its own use before any public policy. We promise no investor return without revenue: real charging (production Mercado Pago) awaits TrioVia’s CNPJ, now being constituted. A payment mock is a mock — never presented as real charging.

- Check-in → open folio → consumption/kitchen → statement → settlement → settled.
- Undo deletion/cancellation within 30 s, with an audited compensating event.

![Itemised stay-bill statement — real tablet screen.](assets/folio-extrato.png)
*Itemised stay-bill statement — real tablet screen.*

> **Declared gate: CNPJ → production Mercado Pago → field-validated charging.**


## 10 · GOVERNANCE — CLPI, LGPD and regulation becoming reports

No point appears without community approval: field-surveyed sites enter as pending and only go public with association approval — such as ASCOFAGAITA. Homes can be vetoed. The tourist is a quantity, not a registration: temporary code, no name, tax ID, phone or e-mail (LGPD, Law 13,709/2018); at lodges and restaurants a reservation may stay anonymous. The public panel shows only aggregated numbers and approved points, in open format (LAI, Law 12,527/2011), and the field-measured series is the missing input for the Management Plan’s carrying-capacity study (SNUC, Law 9,985/2000).

Regulation already demands what paper cannot deliver — and the design is for the report to come from the same entrance record, with no parallel spreadsheet: daily submission to SEDEMATUR (Mateiros Decree 131/2019, art. 5 — offline queue ready, daily receipt to build); monthly voucher accounting (Mateiros Law 154/2017, art. 2 — planned); quarterly and annual TTS report (Decree 099/2026, arts. 12–15 — from 1 Jan 2027 and subject to court decision); visitation-impact monitoring (Law 15,180/2025, art. 3, XII — panel and CSV already exist). Today the coordination panel already exports CSV; official reports are in development and outside the proposed pilot scope.

- Roles per territory and least-privilege service account.
- Corrections always with a reason; nothing is erased — full audit trail.

![Site registration: enters pending until community approval.](assets/g-01-novo-local.png)
*Site registration: enters pending until community approval.*

> **Source: triovia.org/jalapao §03 and §06.**


## 11 · EVIDENCE — What has been tested, with date and source

On 6 Sep 2026, at the Beija-Flor attraction, the field test recorded 16 groups and 145 visitors with no connectivity — TRL 6 evidence: prototype demonstrated in a relevant environment. It is not a contracted pilot nor commercial operation, and the field pilot has not started yet: that is why we do not publish visitation numbers as if they were operations.

The bench confirms the rest: 2 real tablets in gate-and-water testing in a test environment (12 Dec 2026), 34 public attraction pages live (12 Dec 2026), sync every 30 s when there is signal, 4/4 services responding in the production check (19 Nov 2026). AI queue forecasting remains research and depends on longer data series — not sold as ready.

- Beija-Flor, 6 Sep 2026: 16 groups · 145 visitors · offline · TRL 6.
- Post tablets with heartbeat: no news for over 30 min and the tablet surfaces at the top of the panel.

![“Post tablets” panel: 2 tablets up to date, version and last upload.](assets/tablets-postos.jpg)
*“Post tablets” panel: 2 tablets up to date, version and last upload.*

> **Sources: NERUDS bulletin 04 (field) · triovia.org/jalapao §04.**


## 12 · HONEST LIMITS — What we do not have — said before you ask

We have no contracted pilot, no citable client and no revenue. We have no real charging: payment validated so far is mock/staging, and mock ≠ Mercado Pago. We have no per-attraction carrying capacity and no closed pressure indicator — we have the instrument to measure, not the measurement. The TV board is not offline-first. AI forecasting is research.

Expected real failures, named: human error at the gate, absent operator, battery, connectivity worse than expected, two tablets at the same attraction creating duplicates still to validate. The critical path is human and operational, not code: TrioVia CNPJ → production Mercado Pago → field-validated charging; LGPD draft to close; real-tablet validation on the field script; bottom-up adoption by the first attractions.

- Whoever invests in or cites this project should do so for what it is: TRL 6 with field evidence and declared gates.

![Day history and synchronisation (demonstration data).](assets/g-02-historico-hoje.png)
*Day history and synchronisation (demonstration data).*

> **Honest limits are part of the product: they separate evidence from marketing.**


## 13 · RESEARCH — Literature as abstraction — citation is not endorsement

The project is applied research by NERUDS/UFT, supported by FAPT and SEPLAN, from April 2025 to March 2027; technical bulletins 01–05 record each stage — from AI visitor-flow management to the voucher’s legal timeline, the international review, the field test and the Monitor V2 roadmap with active transparency. The team: Cleiton Silva Ferreira Milagres (general coordination), Poliana Oliveira Cardoso and Renata Rauta Petarly (research/extension), Rafael Luciano da Silva, Pedro Augusto Miranda Borges and Lynda Carvalho Lopes (students).

We mapped 335 literature entries by epic, with transfer caveats for offline territory, recording what we abstracted, what we discarded and why — per-actor thresholds, human fallback, sharing before big data, privacy by design. Citing an author is not being endorsed by them: our question to each cited author is where we stretched the model beyond what it supports.

- Study → abstraction → system function → caveat → question to the author.
- A cited author’s disagreement is recorded, not hidden.

![Territorial listening in another field visit: table conversation with a map and documents. Photos supplied by Rafael; place and people are not identified in this caption.](assets/campo-escuta-05.jpg)
*Territorial listening in another field visit: table conversation with a map and documents. Photos supplied by Rafael; place and people are not identified in this caption.*

> **Source: triovia.org/jalapao §07 (NERUDS, team and bulletins).**


## 14 · THE INVITATION — Next steps — and what we ask of you

The next step is not selling licences without fieldwork. It is bottom-up adoption by the first attractions, TV boards distributed at support points, carrying capacity built from the measured series and the CNPJ gate unlocking real charging. TrioVia — three operating partners, in-house engineering and continuous operation — builds and operates: “software does not fail on screen; it fails when nobody operates it after deploy.”

To cited authors: comment on our reading — factual correction, transfer caveat, disagreement or a missed application. To investors and B2G managers: follow adoption and measurement, with the previous page’s limits on the table. To attractions, lodges and guides: the tablet counts, the queue moves, the bill closes — and the whole territory can finally see where there is space.

- triovia.org/jalapao · jalapao.triovia.org · github.com/rafaloct/jalapao-monitor-v2
- Visual identity: Swiss-Style Mineral Grid 2026 (triovia.org/identidade-visual).

![Territorial listening in another field visit: conversation circle under a tree. Photos supplied by Rafael; place and people are not identified in this caption.](assets/campo-escuta-09.jpg)
*Territorial listening in another field visit: conversation circle under a tree. Photos supplied by Rafael; place and people are not identified in this caption.*

> **Explore more of the Jalapão. Know where there is space now.**


## GALLERY · FIELDWORK AND TERRITORIAL LISTENING — Another field visit, the same listening before technology

Ten records supplied by Rafael from another field visit replace the photos previously captioned “location to be confirmed”. They show the work that precedes any system: sitting down, listening, looking at the map and filling in paper with the people who live in the territory. Place and people are not identified in the captions; the images are not presented as a specific Jalapão attraction.


![Table conversation during territorial listening in another field visit.](assets/campo-escuta-01.jpg)
*Table conversation during territorial listening in another field visit.*


![Map and forms on the table during territorial listening.](assets/campo-escuta-02.jpg)
*Map and forms on the table during territorial listening.*


![Reading documents and a map at a field-work table.](assets/campo-escuta-03.jpg)
*Reading documents and a map at a field-work table.*


![Another view of reading documents and a map in the field.](assets/campo-escuta-04.jpg)
*Another view of reading documents and a map in the field.*


![Group gathered around a table with a map, in another field visit.](assets/campo-escuta-05.jpg)
*Group gathered around a table with a map, in another field visit.*


![Another view of the group gathered around a table with a map.](assets/campo-escuta-06.jpg)
*Another view of the group gathered around a table with a map.*


![Indoor conversation circle during territorial listening.](assets/campo-escuta-07.jpg)
*Indoor conversation circle during territorial listening.*


![Another view of the indoor conversation circle.](assets/campo-escuta-08.jpg)
*Another view of the indoor conversation circle.*


![Conversation circle under a tree in another field visit.](assets/campo-escuta-09.jpg)
*Conversation circle under a tree in another field visit.*


![Another view of the conversation circle in a yard, under a tree.](assets/campo-escuta-10.jpg)
*Another view of the conversation circle in a yard, under a tree.*


## Fontes / Sources

- triovia.org/jalapao — official product page (pain, ecological lock, quotas, reports, evidence, governance, NERUDS).
- jalapao.triovia.org — public hub and reception TV board (/tv).
- triovia.org/identidade-visual — TrioVia Official Brand Manual & Design System 2026 (Swiss-Style Mineral Grid; #FBF9F5, #C85A17, #0B4F59, #1F7A5C, #D99B26; Space Grotesk / JetBrains Mono).
- triovia.org — thesis, 5-step cycle, 6 systems, partner team.
- NERUDS/UFT technical bulletins 01–05 (neruds.org) — historical attempts and the Beija-Flor field test.
- Screenshots: real tablet/Hub/board screens (project assets and hub/public/captacao); demonstration data where indicated. Field/territorial-listening photos: 10 records from another field visit supplied by Rafael on 18 Dec 2026, included without identifying place or people; not presented as a specific Jalapão attraction.
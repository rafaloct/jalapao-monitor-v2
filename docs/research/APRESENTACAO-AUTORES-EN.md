# Jalapão Monitor — autores/investidores (EN)

> Real screenshots (local assets; TV board from hub/public/captacao/11_telao_recortado.webp). TrioVia identity. No invented traction.


## Jalapão Monitor

`TRIOVIA · AUTHORS & INVESTORS`
- Tourist-flow management and territorial planning in a remote Brazilian Cerrado territory.
- For cited authors and investors: what we built, the field evidence — and what we do NOT know yet.
- No contracted pilot, no citable client, no revenue. Mock/staging ≠ commercial operation.

`triovia.org/jalapao · github.com/rafaloct/jalapao-monitor-v2`


![Territorial web panel (13 Dec 2026 capture, triovia.org/jalapao)](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Territorial web panel (13 Dec 2026 capture, triovia.org/jalapao)*


## Cerrado, veredas and fervedouros

`TERRITORY`
- Cerrado: tropical savanna, biodiversity hotspot, Brazil's “water tank”.
- Veredas: wet strips with buriti palms, fragile soil. Fervedouro: crystal spring over fine sand — few bathers at a time, short cycles.
- The attraction is at once a fragile ecosystem and a local livelihood. Small capacity is not a detail: it is the problem.

`spring → vereda/buriti → fervedouro (small capacity) → group queue`


![Group in the water: queue, timer, occupancy](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Group in the water: queue, timer, occupancy*


## Jalapão State Park in numbers

`TERRITORY · NERUDS`
- PEJ: 158,970 ha, managed by Naturatins. Surroundings: dirt roads, 4x4, traditional/quilombola communities, family lodges, local guides.
- 53,966 visitors in 2023 (NERUDS) — real demand on small-capacity sites with poor connectivity.
- Open gap: carrying capacity per attraction is not yet established — without it, any quota is a guess.

`PEJ 158970 ha · Naturatins · 53966 visitors (2023)`


![Manager territorial panel](https://triovia.org/jalapao/assets/x-08-gestor-territorio.png)
*Manager territorial panel*


## Two decades of attempts — and why they failed

`NERUDS BULLETINS 01–05`
- 2018: paper voucher — operator resistance; manual control neither scales nor yields a time series.
- Decree 131/2019: mandated an offline system — never deployed. The norm recognised the problem; delivery never came.
- 2021: PPP cancelled. 2026: TTS fee under injunction, then reinstated — a fiscal instrument without flow counting stays blind.

`paper (2018) → offline decree not deployed (2019) → PPP cancelled (2021) → TTS injunction/reinstated (2026)`


## Fragmentation: nobody sees the whole territory

`NERUDS BULLETINS 01–05`
- Each attraction, lodge and guide sees only its own gate. Some overflow, others empty out, nobody redirects with data.
- Without entrance counting there is no fair queue, no wait forecast, no evidence for public policy (B2G).
- Literature assumes sensors/Wi-Fi/ticketing. Here: operator + tablet, offline, 4x4 groups. How much literature survives transfer?

![Queue with position, waiting time and forecast](https://triovia.org/jalapao/assets/op-09-fila-3grupos.png)
*Queue with position, waiting time and forecast*


## Beija-Flor, 6 Sep 2026: offline works

`FIELD EVIDENCE · NERUDS`
- Field test at Beija-Flor attraction: 16 groups, 145 visitors recorded with no connectivity.
- TRL 6 evidence: prototype demonstrated in a relevant environment — not a contracted pilot, not commercial operation.
- The minimum proof earlier attempts lacked: counting at the entrance, offline, with a local operator.

`2026-09-06 · 16 groups · 145 visitors · offline · TRL 6`


![Day records with filters (demonstration)](https://triovia.org/jalapao/assets/op-20-registros.png)
*Day records with filters (demonstration)*


## The tool on one page

`SYSTEM`
- Offline-first tablet counts entry/exit, queue and bookings — poor connectivity is a design premise, not an exception.
- PocketBase syncs when signal returns: outbox, idempotency, multi-tablet sync-down, “synced at HH:MM”.
- Web Hub: occupancy, territorial pressure, aggregate export. Tourist without app: queue QR and /conta.

`tablet (offline) → outbox → PocketBase → Hub / tourist QR / TV kiosk / report`


![Manager territorial panel](https://triovia.org/jalapao/assets/x-08-gestor-territorio.png)
*Manager territorial panel*


## Worked example: fervedouro, 10am

`FLOW`
- Group of 8 arrives by 4x4; operator registers offline. Queue of 3 groups; QR on the group's phone, no app/registration.
- Wait away from the water, with position and forecast. Timer frees the water; exit recorded; opportunistic sync.
- Direct tourist benefit: less waiting in the sun, less frustration, an alternative site with space.

`arrival → queue (QR) → water (timer) → exit → next site with space`


![Queue QR on tablet → position on phone](https://triovia.org/jalapao/assets/op-05-qr-turista.png)
*Queue QR on tablet → position on phone*


![Group in water with timer](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Group in water with timer*


## Territorial TV board: 5 scenes, distributed

`TV KIOSK · /tv`
- Kiosk TV at /tv with 5 scenes (pressure, numbers, origin, flow, territory) for lodges, gates and support points.
- Honest: the TV board is NOT offline-first. It keeps the last synced snapshot and shows data age — no fake “real time” without signal.
- No PII on the board: aggregates per attraction only. T6 is imposed on nobody — adoption is voluntary (bottom-up).

`synced snapshot → 5 scenes → local decision (data age visible)`


![TV kiosk /tv (hub/public/captacao/11_telao_recortado.webp)](https://triovia.org/jalapao/assets/11_telao_recortado.png)
*TV kiosk /tv (hub/public/captacao/11_telao_recortado.webp)*


## Bottom-up: attraction adoption benefits tourists

`TERRITORIAL PLANNING`
- Nothing imposed top-down: each adopting attraction becomes visible (occupancy, queue, nearby alternative).
- Adopters gain redistributed flow; tourists gain predictable waits; the territory gains data for planning.
- Suggest only if: open today + <80% quota + community approval (FPIC/CLPI) + ≤60 min by 4x4. Listing ≠ recommending.

`open ✓ → quota <80% ✓ → FPIC ✓ → ≤60min 4x4 ✓ → suggest`


![Occupancy, queue and daily pressure on web panel](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Occupancy, queue and daily pressure on web panel*


## The stay account (folio)

`FOLIO · OPERATOR ROI`
- Operator-posted consumption, itemised statement, always-derived balance, full/partial/mixed settlement. Kitchen: order → confirm → serve → charge.
- /conta/<token>: guest sees the account and orders meals, server-side price, no PII.
- ROI here is the local operator's (less notebook, less leakage) — we promise no investor return without revenue. Real charging awaits CNPJ/production Mercado Pago.

`check-in → open folio → consumption/kitchen → statement → settlement → settled`


![Stay accounts (tablet)](https://triovia.org/jalapao/assets/folio-contas.png)
*Stay accounts (tablet)*


![Itemised statement](https://triovia.org/jalapao/assets/folio-extrato.png)
*Itemised statement*


![Kitchen: covers and states](https://triovia.org/jalapao/assets/folio-cozinha.png)
*Kitchen: covers and states*


![Close account: methods and balance](https://triovia.org/jalapao/assets/folio-fechar.png)
*Close account: methods and balance*


## FPIC, privacy and roles

`GOVERNANCE`
- No public point without community approval (FPIC/CLPI); homes can be vetoed.
- Tourist is a quantity, not a registration: temporary code, no name/ID/phone (LGPD). Public data aggregated.
- Role/territory access, least-privilege service account. Corrections always with reason; 30s undo via compensating event — nothing is deleted.

![Place registration: pending until approved](https://triovia.org/jalapao/assets/g-01-novo-local.png)
*Place registration: pending until approved*


![Day history and sync (demonstration)](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Day history and sync (demonstration)*


## Literature as abstraction — citation ≠ endorsement

`LITERATURE`
- 335 entries mapped by epic (LITERATURE_MAP), with transfer caveats for an offline territory.
- Treiblmaier→actor thresholds; Trihas/Cavada-Not→human fallback; Gajdošík→sharing before big data; Tussyadiah→privacy by design.
- We record what we abstract, discard and why. Our question to authors: where do we stretch your model beyond what it supports?

`study → abstraction → system function → caveat → question to author`


## Evidence and limits

`HONEST LIMITS`
- Evidence: Beija-Flor field TRL 6 (16 groups/145 visitors offline), 2 real tablets on the bench, synthetic staging, /tv board with snapshot.
- We do not have: contracted pilot, citable client, revenue, real charging, per-attraction carrying capacity, closed pressure indicator.
- Expected real failures: human error, absent operator, battery, connectivity worse than assumed.

![Bench evidence, not commercial operation](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Bench evidence, not commercial operation*


## Inovato and references — facts only

`ECOSYSTEM · NO INVENTION`
- Inovato: only a TDS Tutor role in pre-incubation at the Smart Tourism Unit is on record. We do not claim Jalapão Monitor as an Inovato product.
- The located Annex 3 belongs to Restaura Amazônia (FBDS) — it is NOT Jalapão's. We cite it only as a labelled geospatial-governance reference.
- Please share the exact name of any Jalapão-applicable Annex 3, if one exists, so we can correct the citation.

`Inovato = TDS Tutor pre-incubation · Annex 3 = Restaura Amazônia/FBDS (reference)`


## What we ask of you

`INVITATION`
- Authors: comment on our reading — factual correction, transfer caveat, disagreement or missed application. Disagreement stays on record.
- Investors/B2G managers: next step is bottom-up attraction adoption + carrying capacity — not licence sales without fieldwork.
- “Cited author” issue, documentation PR or reply to the original email. Thank you for the full text.

`github.com/rafaloct/jalapao-monitor-v2 · triovia.org/jalapao`

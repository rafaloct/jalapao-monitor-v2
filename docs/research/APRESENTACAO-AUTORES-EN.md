# Jalapão Monitor — apresentação visual aos autores (EN)

> Prints reais de triovia.org/jalapao e tablet/folio (print no PDF local; imagem: painel web). Sem tração inventada.


## Jalapão Monitor — briefing for cited authors
- Tourist-flow management in a remote Brazilian Cerrado territory
- UFT/FAPT/SEPLAN extension research · TrioVia · public repository
- What we built, where your study enters — and what we do NOT know yet. No contracted pilot, no citable client, no revenue.

![Live territorial web panel (13 Dec 2026 capture, triovia.org/jalapao)](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Live territorial web panel (13 Dec 2026 capture, triovia.org/jalapao)*


## 1 · Cerrado, veredas and fervedouros
- Cerrado: tropical savanna, biodiversity hotspot, Brazil's 'water tank'.
- Veredas: wet strips with buriti palms, fragile hydromorphic soil.
- Fervedouro: crystal spring over fine sand — few bathers at a time, short cycles. Fragile ecosystem and local livelihood at once.

`spring → vereda/buriti → fervedouro (small capacity) → group queue`


![Group in the water: queue, timer, real-time occupancy](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Group in the water: queue, timer, real-time occupancy*


## 2 · Territory and local regulation
- Jalapão State Park and surroundings (Tocantins): dirt roads, 4x4, intermittent connectivity.
- Traditional/quilombola communities, family lodges, local guides.
- Mateiros: licensed guide mandatory, max 10 people/guide. Dunes quota 600/day; Serra do Espírito Santo 250/day (IN Naturatins 02/2024).

`current norm → versioned quota → counter → suggest only <80% of quota`


![Place registration: pending until approved](https://triovia.org/jalapao/assets/g-01-novo-local.png)
*Place registration: pending until approved*


## 3 · Problem: invisible crowding
- Without entrance counting, nobody knows how many are in a fervedouro now or where to redirect a group.
- Queues without information, some sites full, others empty, no time series.
- Literature assumes sensors/Wi-Fi/ticketing. Here: operator + tablet, offline, 4x4 groups. How much literature survives transfer?

![Queue with position, waiting time and forecast](https://triovia.org/jalapao/assets/op-09-fila-3grupos.png)
*Queue with position, waiting time and forecast*


## 4 · Tool on one page
- Offline-first tablet counts entry/exit, queue and bookings.
- PocketBase syncs when signal returns (outbox, idempotency, multi-tablet sync-down).
- Web Hub: occupancy, territorial pressure, aggregate export. Tourist without app: queue QR and /conta.

`tablet (offline) → outbox → PocketBase → Hub / tourist QR / report`


![Manager territorial panel](https://triovia.org/jalapao/assets/x-08-gestor-territorio.png)
*Manager territorial panel*


## 5 · Worked example — fervedouro, 10am
- Group of 8 arrives by 4x4; operator registers offline on tablet.
- Queue: 3 groups; QR on group's phone, no app/registration, wait away from water.
- Timer frees the water; exit recorded; opportunistic sync shows 'synced at HH:MM'.

`arrival → queue (QR) → water (timer) → exit → next site with space`


![Queue QR on tablet → position on phone](https://triovia.org/jalapao/assets/op-05-qr-turista.png)
*Queue QR on tablet → position on phone*


![Group in water with timer](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Group in water with timer*


## 6 · Example — waterfall counter and records
- Waterfalls: arrivals, real-time vacancies and daily turnover by tap.
- Corrections always with reason; 30s undo with compensating event — nothing is deleted.
- Day close becomes report/CSV with audit trail (official reports still in development).

![Waterfall counter](https://triovia.org/jalapao/assets/x-01-contador-cachoeira.png)
*Waterfall counter*


![Day records with filters](https://triovia.org/jalapao/assets/op-20-registros.png)
*Day records with filters*


## 7 · Hub and ecological guardrail
- Suggest only if: open today + <80% quota + community approval in traditional territory + ≤60 min 4x4 road.
- Near means road, not straight line: km and 4x4 minutes in same corridor.
- Listing is not recommending: suggestions spread out to avoid convoys.

`open ✓ → quota <80% ✓ → FPIC ✓ → ≤60min 4x4 ✓ → suggest`


![Occupancy, queue and daily pressure on web panel](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Occupancy, queue and daily pressure on web panel*


## 8 · Folio: the stay account
- Operator-posted consumption, itemised statement, always-derived balance, full/partial/mixed settlement.
- Kitchen: order → confirm → serve → charge; default cutoff 16:00.
- /conta/<token>: guest sees account and orders meal, server-side price, no PII. Mock/staging ≠ real Mercado Pago; CNPJ gate.

`check-in → open folio (print no PDF local; imagem: painel web) → consumption/kitchen → statement → settlement → settled`


![Stay accounts (tablet)](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Stay accounts (tablet)*


![Itemised statement](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Itemised statement*


![Kitchen: covers and states](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Kitchen: covers and states*


![Close account: methods and balance](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Close account: methods and balance*


## 9 · Governance, FPIC and privacy
- No public point without community approval (FPIC/CLPI); homes can be vetoed.
- Tourist is a quantity, not a registration: temporary code, no name/ID/phone (LGPD).
- Public data aggregated; role/territory access; least-privilege service account.

![Day history and sync (demonstration data)](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Day history and sync (demonstration data)*


## 10 · Literature as abstraction
- 335 entries; promotions mapped by epic in LITERATURE_MAP, with transfer caveats.
- Treiblmaier→actor thresholds; Trihas/Cavada-Not→human fallback; Gajdošík→sharing before big data; Tussyadiah→privacy by design.
- We record what we abstract, discard and why. Citation ≠ endorsement.

`study → abstraction → system function → caveat → question to author`


## 11 · Evidence and honest limits
- Tested: 2 real tablets in test environment (12 Dec 2026), 34 public pages, 30s sync with signal, synthetic staging.
- Not: contracted pilot, citable client, revenue, real charging, pressure indicator (#9/#11 open gap).
- Real failures: human error, absent operator, battery. Mar/2027 goal is objective, not traction.

![Bench evidence, not commercial operation](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Bench evidence, not commercial operation*


## 12 · What we ask of you
- Comment on our reading: factual correction, transfer caveat, disagreement or missed application.
- Where do we stretch your model beyond what it supports? What minimum data would you require?
- 'Cited author' issue template, documentation PR or reply to original email. Disagreement stays on record.

`github.com/rafaloct/jalapao-monitor-v2 · triovia.org/jalapao · thank you for the full text`

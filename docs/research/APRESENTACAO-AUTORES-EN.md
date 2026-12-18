# Jalapão Monitor — full briefing for cited authors

> Briefing document (EN). Portuguese version: `APRESENTACAO-AUTORES-PT.md`.
> Slides: `apresentacao-autores.html` / `apresentacao-autores.pdf`.
> No invented traction: no contracted pilot, no citable client, no revenue.
> Staging/mock validation is not production operation.

## Jalapão Monitor — a briefing for cited authors

- Tourist-flow management in a remote Brazilian Cerrado territory
- Extension research UFT/FAPT/SEPLAN · TrioVia · public repository
- For authors who replied to our full-text request during the systematic review: what we built, where your study fits, and what we do NOT yet know.

## 1 · The biome: Cerrado, veredas and fervedouros

- Cerrado: tropical savanna, Brazil's second-largest biome, a biodiversity hotspot and the country's 'water tank' — headwaters of major basins.
- Veredas: wet strips along watercourses, with buriti palms, hydromorphic soils and high fragility to trampling and compaction.
- Fervedouros: crystal-clear springs over fine sand; water pressure keeps bathers afloat. Small, sensitive physical capacity: few bathers at a time, short cycles.
- Dunes, waterfalls, canyons and lagoons complete a mosaic where each attraction is both a fragile ecosystem and a local livelihood.

## 2 · The Jalapão territory (Tocantins)

- Remote eastern Tocantins: dirt roads, long 4x4 distances, intermittent or absent connectivity at attractions.
- Jalapão State Park (PEJ) and surroundings, with traditional communities — including quilombola communities — family lodges, restaurants and local environmental guides.
- Strong local regulation: a licensed guide is mandatory at natural attractions in Mateiros; groups are capped (max. 10 people per professional); daily quotas and environmental/municipal rules apply per attraction.
- Tourism is meaningful income, yet management still runs on paper, notebooks and messages — real occupancy is invisible in useful time.

## 3 · The problem

- Without reliable counting at the gate, nobody — operator, municipality or tourist — knows how many people are in a fervedouro right now, how close the quota is, or where to redirect a group.
- Result: uninformed queues, attractions above comfortable/safe levels while others sit empty, and no time series for planning.
- Literature models assume sensors, dense Wi-Fi or digital ticketing. Here there is one operator with a tablet, offline, counting groups arriving by 4x4.
- Research question: how much of the tourist-flow literature survives this transfer — and what must be reinvented?

## 4 · The tool on one page

- Offline-first Android tablet at the attraction: group entry/exit counting, fervedouro queue (queue → water → done, with timer), lodge/restaurant reservations and check-in.
- PocketBase backend: syncs when signal returns (transactional outbox, idempotency, reconciliation across tablets at the same attraction).
- Web Hub (Next.js): real-time occupancy, fervedouro pipeline, hourly flow, weekly heatmap, visitor origins, export and aggregated data for public management.
- Tourist needs no app: QR queue and a public stay-account page (/conta) to view charges and order meals — no sign-up, no PII.

## 5 · Field tablet: offline is the normal case

- Everything works offline; sync is opportunistic and the operator sees 'synced at HH:MM' — explicit trust, not assumed.
- Two tablets at one attraction converge without duplicates (sync-down + idempotency); posting after closing is rejected on the other device.
- Undo delete/cancel within 30 s with an audited compensating event — nothing is erased; correction is an event.
- Built for the local operator, not the tourist: large targets, WCAG AA contrast, pick-from-list (never type a room or a name).

## 6 · Hub and data for management

- Coordination sees every attraction: who is full, who has room, where queues grow.
- Nearby-destination suggestion only if open, below 80% of quota and within ~60 min of 4x4 road — an explicit rule, not a black box.
- Public data are aggregated; personal-data minimisation by design (Brazil's LGPD), role- and territory-scoped access matrix.
- Export and per-date history so municipality/association can plan season, enforcement and investment.

## 7 · Folio: the stay account (and what it is not)

- The folio belongs to the stay, not the tourist: restaurant/kitchen charges posted by the operator, itemised statement, full/partial/mixed settlement, agency account per period.
- Balance is always derived from entries — never typed. Void/correction/transfer are audited compensating events.
- Public /conta/<token> page: guest views the account and orders meals with server-side menu pricing, configurable cutoff (default 16:00), exposing no personal data.
- The seller is the attraction/operator; the platform records and facilitates settlement. Real Mercado Pago charging still depends on company registration (CNPJ) — validation so far is mock and staging, not production billing.

## 8 · Governance, communities and privacy

- Traditional territory requires community approval (FPIC — free, prior and informed consent) before any deployment; citations or ready code do not replace consent.
- No individual tourist tracking, no facial recognition, no PII in the folio; photos/media go through policy and moderation.
- Territory-scoped roles (operator, coordinator, manager, researcher) with tested access rules; Hub service account with least privilege.
- The goal is aggregated data for collective decisions — not surveillance of visitors or workers.

## 9 · Where the literature fits: abstraction, not transplant

- Systematic review with a 335-entry library; promoted studies are mapped by function/epic in docs/research/LITERATURE_MAP.md, with transfer caveats.
- Recent examples: per-actor adoption thresholds (Treiblmaier) become a prospecting/pilot checklist; frictionless contact and human fallback (Trihas; Cavada/Not) shape queue and /conta; data-sharing before 'big data' (Gajdošík); privacy by design (Tussyadiah).
- Each promotion records what we abstracted, what we discarded and why — including studies read and NOT promoted, with justification.
- Citation is not endorsement, in either direction. Accuracy reported in studies was not reproduced locally.

## 10 · Honest limits (read before commenting)

- No contracted field pilot, no citable client, no revenue: the goal is delivery to a client/municipality, with the commercial association and its attractions as a target by March 2027 — a target, not traction.
- Current validation: automated tests, staging with synthetic data, bench tablets. A payment mock is not real Mercado Pago; company registration in progress blocks production charging.
- Counting is manual and sparse: human error, absent operator and flat tablet battery are real failure modes, not exceptions.
- The tourism-pressure indicator (#9/#11) remains an open gap: we do not fill it with abstracts or advocacy.

## 11 · What we ask of you, the author

- Comment on our reading of your study: factual correction, transfer caveat for Cerrado/veredas and remote territory, disagreement in interpretation, or an application we missed.
- Especially: where does our abstraction stretch your model beyond what it supports? What minimum data would you require before any claim?
- Channels: issue with the 'Cited author comment' template, documentation PR, or reply to the original e-mail — recorded with attribution and your permission.
- Unresolved disagreement stays on record as disagreement, in the cited document.

## 12 · References and entry points

- Repository: github.com/rafaloct/jalapao-monitor-v2 · Literature map: docs/research/LITERATURE_MAP.md
- Author invitation: docs/research/AUTORES-CONVIDADOS.md · Contribute: CONTRIBUTING.md
- Sites: triovia.org · triovia.org/jalapao
- Thank you for sending the full text — this briefing is the follow-up several of you asked for.

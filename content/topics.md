# eco360.ai blog — approved topic list

Source: vault `07 Marketing/eco360.ai blog - topic list (proposal).md`, approved by Jyri 19.12.2026 (list and order of the first four). Copied here 21.12.2026 so the scheduled task can read it from the repo. Update the Status column when a draft branch is pushed and when a post is published.

**Reader:** manufacturing subcontractors and contract manufacturers supplying EU automotive and electronics OEMs — usually the quality, compliance or sustainability person who answers customer data requests by hand. Secondary reader: the OEM buyer who asks.

**Rules every post follows** (`content/claims-rules.json`, approved 19.12.2026): no "certified", "compliant with", "approved", "guaranteed"; a source URL for any CO₂/emission figure, percentage or named EU regulation; "REACH SVHC" when talking about what Eco360 screens; bare "REACH" only for the regulation itself, with a source. Posts explain the problem and the rules; they do not promise outcomes. Customer names (e.g. Promeco) are never used without permission.

**Regulatory status changes.** Topics marked ⚠ depend on a regulation whose status or dates may have moved; the writer checks the current status on EUR-Lex / the Commission page at writing time and cites it.

**Status values:** `published` (on main, approved), `draft branch` (a `blog/...` branch exists, waiting for approval or revision), `open` (not started).

## First four (one per week, approved order)

| Order | # | Topic | Status |
|---|---|---|---|
| 1 | 1 | IMDS request walk-through — speaks directly to the buyer named in the hero | published 21.12.2026 — `imds-request-what-it-asks-for` |
| 2 | 13 | Part-level PCF — the second half of the hero promise | published 22.12.2026 — `part-level-pcf-what-buyers-ask` |
| 3 | 7 | REACH SVHC candidate list — recurring, evergreen, easy to source | draft branch `blog/2026-12-29-reach-svhc-candidate-list` |
| 4 | 15 | PACT — uses the verified PACT conformant status and the catalog listing | open |

After these four, the writer picks from the remaining open topics.

## All topics

### A. Customer data requests (the core problem)

| # | Topic | Sources | Status |
|---|---|---|---|
| 1 | What an IMDS request from an automotive customer actually asks for — and where suppliers lose time. Plain walk-through of a request, the fields, the typical back-and-forth. Links: homepage hero, "Send us a file". | IMDS (mdsystem.com) documentation | published 21.12.2026 — `imds-request-what-it-asks-for` |
| 2 | From bill of materials to IMDS entry: what part-level material data looks like. One fictional part, from BOM line to material tree. | IMDS documentation | open |
| 3 | Why "zero" is not a mass: common errors in supplier material data. Missing masses, unit mix-ups, placeholders, refusals mistaken for values. | IMDS recommendations | open |
| 4 | Full material declaration or declaration of conformity — which one is your customer asking for? | IPC-1752A, IEC 62474 standard pages | open |
| 5 | IPC-1752A and IEC 62474: the exchange formats behind electronics material declarations. What they contain, how they are checked against the schema. | IPC, IEC 62474 database | open |
| 6 | Five customers, five formats, one dataset. Why keeping one source of part data beats answering each request separately. | None needed unless figures are used | open |

### B. Substances

| # | Topic | Sources | Status |
|---|---|---|---|
| 7 | The REACH SVHC candidate list grows twice a year: what changes for a supplier each time. | ECHA candidate list page, REACH (EUR-Lex) — bare "REACH" allowed here with source | draft branch `blog/2026-12-29-reach-svhc-candidate-list` (3rd of the first four) |
| 8 | SCIP notifications: when an article with an SVHC needs a database entry. | ECHA SCIP pages, Waste Framework Directive (EUR-Lex) | open |
| 9 | RoHS exemptions expire: why suppliers need to track them part by part. | RoHS Directive (EUR-Lex), Commission exemption pages | open |
| 10 | ⚠ The PFAS restriction proposal: what a component supplier should check now. | ECHA PFAS restriction pages | open |
| 11 | GADSL for automotive suppliers: declarable and prohibited substances. | GADSL (gadsl.org) | open |
| 12 | TSCA and Prop 65 for EU suppliers whose customers ship to the US. | US EPA (TSCA), OEHHA (Prop 65) | open |

### C. Carbon footprints (part-level PCF)

| # | Topic | Sources | Status |
|---|---|---|---|
| 13 | Part-level PCF: what a buyer means when they ask a subcontractor for a carbon footprint. | GHG Protocol Product Standard, ISO 14067 page | published 22.12.2026 — `part-level-pcf-what-buyers-ask` |
| 14 | Primary data, secondary data and why every figure needs a confidence tier. Ties to "No number without a tier". | GHG Protocol, PACT Methodology | open |
| 15 | PACT: how product footprints travel from supplier to customer. Uses the PACT conformant status in approved wording only ("PACT conformant"; customers can publish footprints to their buyers through our PACT conformant API — only what they choose to publish). | carbon-transparency.org, PACT Technical Specifications V3.0 | open — 4th of the first four |
| 16 | Scope 3 category 1 from your customer's side: why they need your number. | GHG Protocol Scope 3 Standard | open |
| 17 | Electricity in a part footprint: location-based, market-based and what can be claimed. | GHG Protocol Scope 2 Guidance; EmpCo for claims (EUR-Lex) | open |
| 18 | Allocation in a machine shop: splitting one factory's emissions across many parts. | ISO 14067 / GHG Protocol Product Standard | open |

### D. Regulation and timelines

| # | Topic | Sources | Status |
|---|---|---|---|
| 19 | Green claims after the Empowering Consumers Directive: what changes for B2B suppliers. Uses the date already verified on the site (27.9.2026). | Directive (EU) 2024/825 on EUR-Lex | open |
| 20 | ⚠ Digital Product Passport under ESPR: what data a supplier will be asked for. | ESPR on EUR-Lex, Commission ESPR pages | open |
| 21 | The Battery Regulation and the battery passport: supplier data requirements. Uses the date already verified on the site (18.2.2027). | Regulation (EU) 2023/1542 on EUR-Lex | open |
| 22 | ⚠ The Omnibus package and CSRD: what changed for suppliers of large companies. | Commission Omnibus pages, EUR-Lex | open |
| 23 | ⚠ CBAM for metal-part suppliers: when embedded-emissions data reaches you. | CBAM Regulation on EUR-Lex, Commission CBAM pages | open |
| 24 | ⚠ The End-of-Life Vehicles proposal: recycled content and the supplier data behind it. | Commission ELV proposal page, EUR-Lex | open |

### E. How-to and proof

| # | Topic | Sources | Status |
|---|---|---|---|
| 25 | How to answer a customer sustainability questionnaire without inventing numbers. | No figures unless sourced | open |
| 26 | "Every number carries its proof" in practice: sources, tiers and dates on each figure. Ties to /claim-methodology. | — | open |
| 27 | Preparing for a customer audit of your material and carbon data. Checklist style. | — | open |

## Not proposed (and why)

- Pricing Brain: dropped entirely (Jyri, 19.12.2026) — not part of eco360.ai. It came from the ScanwAi session's brief.
- WEEE triage (suggested in the brief): speaks to recycling buyers, not the buyer the homepage now names. Can be added later as its own series if marketed on eco360.ai.
- Posts about Eco360's own customers or results: need customer permission and sourced figures.

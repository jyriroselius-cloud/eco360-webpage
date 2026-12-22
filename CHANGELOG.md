# Changelog — eco360-webpage

## [2.8.0] — 2026-12-22

### Blog: social title cards, phone-readable diagrams

- **Title card per post** (`scripts/lib/card.mjs`): 1200×630 PNG `blog/<slug>/social-card.png` (dark, green accent, Instrument Sans title wrapped by measured width, "eco360.ai/blog" in IBM Plex Mono; resvg + repo fonts). It is the og:image, twitter:image and JSON-LD image of every post. The front matter `image` (the diagram) stays the card on the /blog index. The PNG copy of the diagram is no longer made; an asset named `social-card.png` is refused.
- **Diagram rule** (CLAUDE.md): portrait, viewBox 720 wide, at most ~1100 tall, no text under 26 px, top to bottom, at most ~6 boxes. `tests/blog_diagram_rule.test.js` fails the build for a viewBox wider than 800 / taller than 1100 or a font-size under 26.
- Both published diagrams redrawn to the rule with the same content: `imds-request-round-trip.svg`, `part-level-pcf-what-buyers-ask.svg` (on a 390 px screen ~0.5x instead of ~0.3x).
- Tests: `tests/blog_images.test.js` (card per post, og/twitter/JSON-LD, name clash), `tests/blog_diagram_rule.test.js`.

## [2.7.1] — 2026-12-22

### Blog approval: publishing is idempotent, no double submit

- 22.12.2026 08:41 a Publish click succeeded (b42c3be) but the page said "The branch changed while publishing. Open the link again." — a second POST lost the race to the first. `publish()` now re-checks main when the branch lookup, the ref update or the merge fails: if main already has the post with `status: approved`, the answer is **Already published** (200), not an error. Covers a concurrent POST, a POST after the branch was deleted, a merge answering 204, and the GET of the link after the publish (no Publish button for a published post). A lost race polls main for a few seconds (3 × `BLOG_SETTLE_MS`, default 1.2 s) for the winner's merge; if main never gets the post the original error stands.
- The approval page disables both buttons after the first submit and ignores a second one (one inline script, no external source, CSP unchanged); the forms are plain submit buttons and work without JavaScript. Back/forward reloads the page.
- Tests: `tests/blog_approve.test.js` (two and three concurrent POSTs = one merge, all answers say published; POST after publish; 204; GET after publish; errors stay errors when main lacks the post; the guard script itself).
- `content/topics.md`: #13 marked published (`part-level-pcf-what-buyers-ask`).

## [2.7.0] — 2026-12-21

### Blog pipeline: failure mail, branch clean-up, visitor links

- **Publish failed mail.** `.github/workflows/blog-publish-failed.yml` (GitHub `deployment_status`, Production, failure/error) runs `scripts/blog-publish-failed.mjs`, which sends a signed request to the new `POST /api/blog-publish-failed`; production mails "Blog publish failed: <title>" (Resend, same recipients as the approval mail, idempotency key per commit). Only a commit whose message is "Publish blog post <slug> (approved by link)" is mailed (read from GitHub); any other failed deploy answers 409 and sends nothing. The signature has its own label, so a notify signature cannot be replayed.
- **Branch clean-up.** After a successful publish merge the approve endpoint deletes the `blog/*` branch (best effort; a failure to delete never fails the publish; nothing is deleted when the merge fails or finds nothing to merge). The token's Contents: Read and write covers it.
- **Blog links for visitors**, only while at least one post is approved (the generator adds them to `public/index.html` at build and removes them when none is left, like the sitemap block; the committed page has none): main nav after DPP (desktop and mobile menu) and the footer Company column. The desktop pill grows by 60 units to make room (from 860 px; between 650 and 860 px the nav link is left out because the pill already sits next to the logo there, the footer link stays). The build throws if an anchor in the page is missing. No "latest posts" block on the home page until there are three posts.
- Tests: `tests/blog_nav_failed.test.js`; `tests/blog_approve.test.js` covers the branch deletion.

## [2.6.0] — 2026-12-21

### Blog pipeline: "Request changes" (Jyri decision 21.12.2026)

- The approval page (`/api/blog-approve?t=…`) now has a **Request changes** form next to Publish: one textarea, 1 to 2,000 characters, POST with the same signed token and `action=changes`. GET still never writes. A POST without `action` is still Publish.
- The POST creates one GitHub issue labelled `blog-feedback` per previewed commit (branch, slug, commit, text in a code fence that cannot be closed from inside; a second submission for the same commit is added to the same issue) and mails a copy to `BLOG_NOTIFY_TO` (Resend, idempotency key from commit and text). Nothing is committed to the post branch. Confirmation: "Thanks — a revised draft and a new approval mail will follow." If the issue cannot be created the mail is the only copy and says so; if both fail the text is shown back in the form so nothing is lost. Feedback on a commit that is no longer the branch head is refused (a newer approval mail exists).
- `npm run blog:feedback` (`scripts/blog-feedback.mjs`, read-only): lists the open `blog-feedback` issues with the feedback (marked untrusted) and the current post text for the revising agent; `npm run blog:feedback -- --verify <blog/branch>` checks a revision touches only the post file and its asset folder (added/modified) and the post is still `draft`.
- Feedback is data: it cannot override the claims rules, add unsourced figures or capability claims, change other files, approve or publish (stated in the issue, the script output and CLAUDE.md; the file list is also enforced by the approve endpoint).
- GitHub token: **Issues: Read and write** is needed in addition to Contents: Read and write.
- `blog:feedback` prints the untrusted text between delimiters that carry a random per-run nonce, so a feedback text cannot fake its own end marker (found in the commit security review).
- Tests: `tests/blog_feedback.test.js` (24).

## [2.5.0] — 2026-12-21

### Blog post images (Jyri, 21.12.2026)

- Approval mail trigger: `scripts/blog-notify.mjs` compares the branch with the merge base with main instead of the last commit (the last commit may be a merge of main into the branch, which hid the draft: found when the first image run sent no mail); the workflow checks out full history.

- Post assets live in `content/posts/<slug>/` (svg, png, webp; max 500 KB each; plain file names, no sub-folders). The generator copies them to `public/blog/<slug>/` and rewrites relative markdown image paths (`![alt](d.svg)` or `./d.svg`) to `/blog/<slug>/d.svg`.
- Build fails on: an image without alt text, a relative image whose file is missing, a path with folders or `..`, an asset over 500 KB or of another type, a front matter `image` that is not one of the post's assets.
- Optional front matter `image` (a file name in the post's folder): used as `og:image`, `twitter:image` (new, also set to the default image for other posts) and the JSON-LD Article `image`, and as a card image on the `/blog` index.
- SVG images also get a PNG copy (1200 px wide) at build, because social sites do not show SVG as a preview. Approach: `@resvg/resvg-js` (devDependency, build time only, prebuilt native binary, no runtime code), with fonts from `templates/fonts/*.ttf` (IBM Plex Mono and Instrument Sans, converted from the site's own woff2 files, SIL OFL) and system fonts off, so the result does not depend on the build machine.
- `api/blog-approve`: a `blog/*` branch may add or modify files under `content/posts/<slug>/` in addition to `content/posts/<slug>.md`; anything else (including `..` paths and other posts' folders) still stops the publish.
- An SVG asset must be self-contained (checked at build, because resvg draws it): no `<script>`, `<foreignObject>`, `<!ENTITY`, `@import`, and every `href` / `url()` must be `#id` or an inline `data:` URI (found in the commit security review: an SVG could otherwise make the build read a local file). The check runs on the text the renderer draws: gzip, UTF-16 and NUL bytes are refused, and character references (`&#x66;ile:`) are resolved before checking.
- Tests: `tests/blog_images.test.js` (19), additions to `tests/blog_approve.test.js` (54). CSP `img-src` already allows `'self'`, unchanged (asserted).

## [2.4.0] — 2026-12-21 (branch `feature/blog-approve-pipeline`, PR open, not merged)

### Blog pipeline phase 2: approval by link (Jyri brief, 21.12.2026)

- `api/blog-approve`: HMAC-signed link (`BLOG_APPROVE_SECRET`, 14 days, bound to the previewed commit). GET shows "Publish <title>?" and never writes; POST sets `status: approved` on the branch (one commit, only `content/posts/<slug>.md`) and merges `blog/*` into main through the GitHub API (`GITHUB_BLOG_TOKEN`). Stale branch, a branch that changes anything else, a merge conflict or GitHub being unreachable give a clear message and no crash.
- `api/blog-notify` + `.github/workflows/blog-notify.yml` + `scripts/blog-notify.mjs`: when a `blog/*` preview is Ready (GitHub `deployment_status`), a signed request (10-minute window) makes production send "Blog draft for approval: <title>" from noreply@eco360.ai with Resend. The GitHub side holds only `BLOG_APPROVE_SECRET`. Preview links are limited to this project's own `eco360-webpage-*-jyriroselius-clouds-projects.vercel.app` origins.
- `tests/blog_approve.test.js` (50 checks): signature, expiry, wrong branch pattern, draft gate, GET never merges, POST, merge-failure paths, notify signature/window/allow-list, CSP.
- `tests/blog.test.js`: the real-repo test checks that a main build never renders a draft, instead of asserting there are no posts at all.
- `CLAUDE.md`: `blog/*` exception and pipeline notes. CSP unchanged (the approve page needs inline styles and same-origin form posts, both already allowed).

## [2.3.0] — 2026-12-19

### The page leads with the BoM flow; widget removed (Jyri, 19.12.2026)

- Sections below the hero reordered (moved as they were, no new claims): stats strip, Send us the file, Every article against the list in force, No number without a tier, Unsubstantiated green claims, The registry is live, Scope 1/2/3, Ask the database (device lookup), Same device different country, The true cost of invisible emissions, Team, Contact
- Hero lede, third sentence: "Substance screening, part-level CO₂ and digital product passports — with a confidence tier on every figure." (reordered only)
- Removed the "Add a live CO₂ card to any product page" widget section (`#widget`), its nav-menu and footer links, the "Public per-product page and embeddable widget" phrase and "product card" / "compliance status" wording in the API card (heading now "API · agent"), and the "embeddable product card" line in `llms.txt`. The section was static markup: no widget script, asset or CSS existed to remove (the shared `.dcard`/`.drow`/`.bomlist` styles are used by the device lookup and BoM sections and stay)
- API and DPP payload descriptions kept (GS1 Digital Link, EN-aligned DPP payload; PACT line)
- New `tests/page_order.test.js`: section order, lookup anchors, hero lede, no widget; no existing test asserted the old order or the widget
- No POPs wording changed (see PR description)

## [2.2.1] — 2026-12-19

### Blog claims rules approved

- `content/claims-rules.json` marked approved (Jyri, 2026-12-19). One change: bare "REACH" is allowed in blog posts only (`blogOnlyRegulations`) and requires a source URL (`reach` rule; "REACH SVHC" is unaffected, "UK REACH" stays banned). The homepage rule in `compliance_copy.test.js` is unchanged: bare "REACH" is still banned there, and the drift guard checks that explicitly
- Fixtures `reach-with-source` (passes) and `reach-without-source` (fails)
- `redirects.test.js`: live guard that `/blog` and `/blog/<anything>` never redirect (200 or 404 only; `/blog` becomes 200 with the first approved post)

## [2.2.0] — 2026-12-19

### Blog engine, phase 1 (no automation, no posts)

- `scripts/build-blog.mjs` (+ `scripts/lib/`): `content/posts/<slug>.md` (front matter `title`, `slug`, `date`, `description` ≤160, `status` draft|approved, `sources`) → `public/blog/index.html`, `public/blog/<slug>.html`, `blog.css`, Atom `feed.xml` (20 newest). `public/blog/` is gitignored and generated at build; the run is idempotent (manifest `scripts/.blog-manifest.json`, also gitignored)
- Runs first in `npm test` and `npm run test:build` (Vercel build). Dependencies (exact, dev): `marked` 18.4.2, `yaml` 2.9.1
- Draft gate: only `status: approved` is rendered, listed, in the sitemap, feed or `llms.txt` — except on a Vercel preview of a branch other than `main` (or with `--drafts`), where drafts render with `noindex` and a banner, still never in sitemap, feed or `llms.txt`. Unset branch = main behaviour
- No approved post = no `/blog` at all (404) and no sitemap/`llms.txt` change; with posts, a marked block (`<!-- blog:start/end -->`) is added to `public/sitemap.xml` (five existing URLs untouched) and a "Blog" section to `public/llms.txt`, generator-driven and removed again when no post is approved
- Article JSON-LD on each post; author and publisher reference the existing Organization (`https://eco360.ai/#org`, legalName Eco360 Oy)
- `vercel.json`: the two `/blog` redirects removed (`/post/:path*` and `/home` kept); `vercel-config.test.js` now expects 11 redirects; `redirects.test.js` drops the live `/blog` checks (offline check instead; live 404 verified after deploy)
- `content/claims-rules.json` + `tests/blog_claims.test.js`: PROPOSED claims rules for posts (approved regulation names, banned words, source URL required for CO₂/emission figures, percentages and named regulations), awaiting Jyri's approval before the first real post
- Tests on fixtures in `tests/fixtures/blog/` (`blog.test.js`, `blog_claims.test.js`); no real post added; `index.html`, other pages and inline styles untouched

## [2.1.12] — 2026-11-27

### Hero CTA order

- Hero secondary links reordered: Book a demo · Send us a file · Look up a device (elements moved as they were; text, targets, classes unchanged). DOM order = visual order = keyboard tab order

## [2.1.11] — 2026-11-27

### Hero eyebrow

- Hero eyebrow label: "Compliance and carbon data for manufacturing supply chains" replaces "The AI platform for the circular electronics economy" (markup and styling unchanged)
- Old phrase appears nowhere else in `public/` or `llms.txt`

## [2.1.10] — 2026-11-27

### Names who it is for

- Hero lede: new line after "ECO360 is the compliance and carbon data layer for physical products." for subcontractors supplying EU automotive and electronics OEMs (part-level IMDS, REACH SVHC, RoHS, PCF); lede max-width 60ch; meta/og/twitter descriptions unified (≤160 chars) — Jyri confirmed IMDS and part-level PCF are supported (27.11.2026)
- "Built for electronics" framing replaced by "Built for manufacturers and their suppliers" in the hero note, meta description, twitter:description, footer and `about.html` meta description
- `llms.txt`: "Audience" section; no customer names; JSON-LD unchanged

## [2.1.9] — 2026-11-27

### Vercel build runs the offline tests

- `vercel.json`: `buildCommand` `npm run test:build`, `installCommand` `npm ci`, `outputDirectory` `public`; all other settings unchanged; served files unchanged (no build step)
- `package.json`: `test:build` (everything except the two live-fetch tests), `test:live` (`headers` + `redirects` against production); `test` unchanged
- `tests/vercel-config.test.js`: offline checks of the security headers and all 13 redirects in `vercel.json`, same expected values as the live tests
- `CLAUDE.md`: gate rule and post-push `test:live` run

## [2.1.8] — 2026-11-27

### Organization JSON-LD: legal name

- `index.html` Organization: `legalName` is now "Eco360 Oy" and `alternateName` "Eco360 Ltd" (Oy is the legal name, Ltd its registered English form); nothing else changed
- EcoGreen360 guard tests unchanged

## [2.1.7] — 2026-11-27

### External profile links

- PACT badge in #platform links to the PACT catalog listing (`carbon-transparency.org/solutions/eco360-platform`, HTTP 200 verified); TODO comment removed; badge image unchanged
- Footer: text links row (LinkedIn, PACT catalog)
- Organization JSON-LD `sameAs`: PACT listing added next to the existing LinkedIn URL
- `llms.txt`: "Profiles" line with both URLs
- Wording unchanged ("PACT Conformant")

## [2.1.6] — 2026-11-18

### Supplier declaration formats in #bom

- `#bom` list: one item — supplier declarations in IEC 62474 and IPC-1752A are read and checked against the official schemas; an undeclared substance stays "not declared", never zero (platform #569, live 17.11.2026)
- `llms.txt`: one line for the same, stating export is not yet available (#570 not built; no export claim on the page)
- Wording: formats we read, not certifications — no "certified", "compliant with" or "approved"

## [2.1.5] — 2026-11-18

### Dependabot added; picomatch advisory open

- `.github/dependabot.yml`: npm, repo root, weekly, max 3 open PRs, minor/patch updates for devDependencies grouped into one PR. Dependabot PRs are reviewed and merged by hand, never auto-merged
- Dependabot alerts and security updates enabled for the repo
- `npm audit` reports picomatch (GHSA-fc5q-39xc-vjpf, high, `<= 4.0.7`) through vitest → vite/tinyglobby → fdir. No patched version exists upstream yet, so the finding stays open (dev-only, not in the published site); Dependabot will propose the fix once one is released
- Published site unchanged (nothing in `public/` touched)

## [2.1.4] — 2026-11-18

### Official PACT Conformant badge

- PACT confirmed Eco360's conformant status by email on 18.11.2026 and sent the press kit. The official badge (`public/badges/pact-conformant.png`, 650×685 RGBA, sha256 `9803d2334a47dfe9ed043cc44cb37cd9d55ed2a1d8446ad47ef5ca8bf1ef48e1`, byte-identical to PACT's file) now sits above the existing "PACT Conformant" line in the #platform "Build on it" card
- Shown unmodified per the PACT communication guidelines (Sept 2025): original PNG served as is (no re-encoding or variants), proportional scaling only (96 px desktop, 80 px at ≤600 px, explicit `width`/`height`), explicit CSS reset so no inherited filter, shadow, radius, opacity or blend applies, no hover effect, no PACT/WBCSD logo
- `alt="PACT conformant — Partnership for Carbon Transparency"`, `loading="lazy"`, no link yet. TODO updated: link the badge to the carbon-transparency.org listing page once PACT lists Eco360. Claim text in `index.html` and `llms.txt` unchanged

## [2.1.3] — 2026-11-17

### Dev tooling: dependency upgrades and lockfile (PR #11)

- Dev dependencies upgraded: `vitest` 2 → 4.1.12, `html-validate` 9 → 11.21.1; no test, config or assertion changes needed (80/80)
- `package-lock.json` added to the repo (reproducible installs with `npm ci`); `npm audit fix` applied first (b868211)
- `npm audit`: 13 vulnerabilities → 0 (all in dev dependencies; nothing in `public/` changed, published site unaffected)

## [2.1.2] — 2026-11-17

### PACT Conformant text claim

- Added "PACT Conformant" text claim to the #platform "Build on it" card in `public/index.html` and to `public/llms.txt` (PR #10). Text only, no PACT or WBCSD logo; a TODO comment marks the PACT Online Catalog link, pending Jyri's listing decision

## [2.1.1] — 2026-10-21

### /about: typed Organization reference on Person nodes

- `worksFor` on both `Person` nodes is now `{"@type":"Organization","@id":"https://eco360.ai/#org"}` (still a reference, no copied properties). A bare `{"@id"}` made validator.schema.org read the target as `Thing` ("Thing is not a known valid target type for the worksFor property") because `#org` is defined on the home page, not on `/about`. `tests/about.test.js` asserts the typed reference exactly.

## [2.1.0] — 2026-10-21

### About page and brand signals (kickoff 07 Marketing, SEO audit 18.10.2026)

- New `/about` page (`public/about.html`): Who we are, Team (founder bios verbatim from the site), Company information (Eco360 Ltd / Eco360 Oy, business ID 3482010-3, VAT FI34820103, postal address, sales@eco360.ai, company LinkedIn), links to `/claim-methodology`, `/privacy`, `/terms`
- Structured data on `/about`: one `@graph` with `AboutPage` (about → `#org`) and two `Person` nodes (`worksFor` → `#org`, `sameAs` → LinkedIn); `Organization` is referenced by `@id`, not duplicated
- `Organization` in `index.html`: `address` as full `PostalAddress` (Hovinrinne 13, 37470 Vesilahti, FI) and `founder` → both Person `@id`s
- Footer: "About" under Company; postal address in the legal line
- `vercel.json`: `/about` redirect removed (own page now); `/about-us` → `/about`
- `sitemap.xml` lists `/about` (5 URLs); `llms.txt` gets a Company line pointing to `/about`
- Tests: `tests/about.test.js` (page, company facts, address read from the single JSON-LD source and compared to page and footer, no bracketed placeholders / TODO / lorem, html-validate, structured data, routing, sitemap, llms.txt, footer). `tests/redirects.test.js`: `/about` and `/about-us` now checked against `vercel.json` (the live alias serves the old config until deploy)
- Post-deploy acceptance (not testable before deploy): `/about` returns 200, `/about-us` redirects permanently to `/about`, Rich Results Test parses `Organization` + 2 × `Person`
- VAT FI34820103 and postcode 37470 confirmed by Jyri 2026-10-21

## [2.0.1] — 2026-10-19

### SEO quick fixes + V3 regressions restored (SEO audit 18.10.2026)

- Footer legal links `#` → `/privacy`, `/terms`, `/claim-methodology`; footer headings h4 → h3
- `<main>` landmark restored; unclosed `.stats` div closed; raw `&` encoded; `type="button"` on buttons; mobile nav gets its own aria-label
- HTML 1.14 MB → 0.12 MB: base64 WebM fallback removed, poster moved to `assets/eco360-hero-poster.jpg`
- Stats render 536 / 47 in static HTML (crawlers and no-JS readers saw 0)
- JSON-LD Organization: vatID, business ID, LinkedIn sameAs; logo → square `icon-512.png`
- "Deepest in electronics" → "Built for electronics" in meta, Twitter and footer (#218 regression)
- Company identity → **Eco360 Ltd** (Eco360 Oy), business ID 3482010-3, VAT FI34820103 across footer, JSON-LD, privacy, terms, claim-methodology and llms.txt (Jyri 2026-10-19; supersedes Decisions.md 2026-09-06)
- `sitemap.xml` lists /claim-methodology, /privacy, /terms; branded `404.html`
- html-validate: `no-autoplay` off (decorative muted hero video, by design)
- Cost estimator: unsourced "~€400,000" Before-card figure replaced with "a recurring six-figure line item"; €320k IFO/BDI anchor dropped from the model note; `UNVERIFIED CLAIMS` marker cleared (#218, Jyri 2026-10-19)

## [2.0.0] — 2026-10-12

### V3-design live — uusi kotisivu tuotantoon (PR #5)

- Uusi V3-design: Instrument Sans + IBM Plex Mono, hero-taustavideo, platform API widget
- `assets/eco360-hero-1080p.{mp4,webm}` hero-taustalle
- CSP: lisätty `fonts.googleapis.com` (style-src), `fonts.gstatic.com` (font-src), `media-src 'self'`
- Kaikki 301-redirectit ja security-headerit säilytetty
- PR #5: https://github.com/jyriroselius-cloud/eco360-webpage/pull/5
- Jyrin päätös 12.10.2026

## [1.7.0] — 2026-10-10

### One headline per promise, third card at 1100px (#365, #366)

- **#365**: `#bom h2` vaihdettu — "Send the file as it is." → "Every article, against the **list in force**." — `#platform` omistaa "Send us the file" -lupauksen; body text koskematta
- **#366**: vaihtoehto (b) — `@media(max-width:1200px) and (min-width:641px){.surfaces .surf:last-child{grid-column:1/-1}}` — orphan kortti kasvaa täyteen leveyteen 641–1200px-bandissa
- PR #4: https://github.com/jyriroselius-cloud/eco360-webpage/pull/4

## [1.6.0] — 2026-10-10

### Sell the service, not the surfaces — Excel in, workbook out (#364)

- **#platform -osio uudelleenjärjestetty:** 4 korttia → 3 korttia (ostopolku)
  - Kortti 1 "Start here — Send us the file": 5 bulletia (7 sheettia, 71 saraketta, 4 reittiä, 12kk/6v säilytys)
  - Kortti 2 "Console": päivitetty lede + 3 bulletia
  - Kortti 3 "API · product card · agent": konsolidoi 3 aiempaa korttia yhdeksi
- **CSS grid:** `.surfaces{repeat(4,1fr)}` → `repeat(3,1fr)`, breakpoint 1200px → 2-kolumni
- **H2:** "Send us the file. Get a **workbook** back."
- **Eyebrow:** "Three ways to start · one engine"
- **Stack caption:** "One engine, six layers. Send a file, drive the console, or build on the API."
- **CTA "Send us a file"** lisätty heroön ja contact-osioon (mailto:sales@eco360.ai)
- Ei kosketa: #bom, tier-väitteet, kattavuusprosentit
- PR #3: https://github.com/jyriroselius-cloud/eco360-webpage/pull/3

## [1.5.0] — 2026-10-10

### Logo swap + Compliance Radar + brand fonts (#225)

- **Logo:** ECO360°-wordmark (`eco360-wordmark-on-dark.svg`) korvaa vanhan pilvilogon nav+footer
- **Favicons:** brand-kitti (ico/svg/apple-touch-icon/icon-192/icon-512/site.webmanifest) korvaa inline data: URI
- **OG-kuva:** `og-image-1200x630.png` (uusi brändikuva)
- **Fontit:** Instrument Sans 700, IBM Plex Mono 400+600, Inter variable self-hostattu woff2:ina — ei CDN-riippuvuuksia
- **Compliance Radar:** korvaa 27.9.2026 vanhentunut EmpCo-countdown
  - Otsikko "are now illegal", eyebrow "in force since 27 September 2026"
  - EmpCo count-up chippi + FI-siirtymächippi (HE 47/2026 ✓ EV 97/2026 vp, 9.6.2026)
  - Seuraava kohde: akkupassi 18.2.2027 (tarkka laskuri)
  - ESPR ~2027/~2029/~2030 = "expected YYYY" (ei sekuntilaskuria)
  - 6-pisteen aikajana, self-advancing
- **`#pricing` → `#contact`** ("Estimate your saving" -linkki)
- +6 testiä (`tests/laws.test.js`, 67 yhteensä): LAWS-vakiokuri

## [1.4.0] — 2026-08-26

### Legal pages + footer identity (#222)

- `public/privacy.html` — GDPR Art. 13–14 privacy notice (data controller, retention, rights, supervisory authority)
- `public/terms.html` — Terms of use (permitted use, IP, limitation of liability, governing law: Finland)
- `public/claim-methodology.html` — Claim methodology: three-tier system (Measured/Derived/Estimated), uncertainty bounds (≥±20% floor), emission factor sources and versions, scope boundary, reproducibility record, claims not made
- `index.html` footer: dead links `/privacy`, `/terms`, `/claim-methodology` replace `href="#"` placeholders
- `index.html` footer: company identity line — "EcoGreen360 Oy · Business ID 3489696-8 · VAT FI34896968 · Finland" replaces COMPANY INFO GATE comment
- +13 tests (58 total): footer link validity, Y-tunnus presence, legal page existence + canonical + back-link + identity + tier explanation + forbidden-word guard

## [1.3.0] — 2026-08-26

### BoM copy accuracy + capability test + /eco360platform redirect (#223)

**Background:** ALL_THEMES in eco360-platform compliance.py is `pfas, svhc, rohs, tsca, prop65`. The page
claimed `RoHS, REACH, POPs and UK REACH` — two regulations the engine does not handle (POPs, UK REACH)
and two it handles as `not_applicable` for EEA-market products (TSCA, Prop 65). PFAS (78% §7 agreement)
was entirely absent from the copy.

**Changes:**
- `public/index.html:791`: "screens every article against RoHS, REACH, POPs and UK REACH" →
  "assesses every article for PFAS, REACH SVHC and RoHS. TSCA and Prop 65 are in scope; for
  EEA-market products they return not_applicable."
- `public/llms.txt:9`: "screening for RoHS, REACH and POPs" → "screening for PFAS, REACH SVHC
  and RoHS (TSCA and Prop 65 in scope; not_applicable for EEA-market products)"
- `vercel.json`: added redirect `/eco360platform → /#platform` (permanent 308). Fragment `#platform`
  exists in index.html — passes the redirect-fragment-resolves-to-an-id test from #215.
- `tests/compliance_copy.test.js` (new): capability-accuracy test — every regulation named in
  marketing copy and llms.txt must appear in ASSESSED, NOT_APPLICABLE_EEA, or EU_FRAMEWORKS.
  Catches future POPs/UK REACH drift without touching the vocabulary test.
- `tests/redirects.test.js`: added live test case for `/eco360platform → /#platform`.

**Tests:** 41 → 43 (+2: BoM regulation accuracy ×2 in compliance_copy.test.js)

## [1.2.0] — 2026-08-26

### SEO head audit — tier-only copy (#214) + offers removal (#216)

**Background:** kickoff #210 rule: no assertion in the head that is not supported in the body.
- `eco_label_snapshots`: 0 rows confirmed (ECO360 Platform DB query 2026-08-26) — "and a source" claim is FALSE.
- Offers array (5700/9120/14820 EUR): prices not visible on page → Google Structured Data policy violation.

**Changes:**
- `meta[description]`: removed "and a source", "Cut EU reporting costs by up to 90%.", "Deepest in electronics."
- `og:description`: removed "and a source"
- `twitter:description`: removed "and a source", "Cut EU reporting costs by up to 90%."
- JSON-LD `SoftwareApplication.description`: removed "and a source"
- JSON-LD `offers` array: removed entirely (Starter/Growth/Professional prices)
- Hero lede (body): "and a source on every figure, cutting EU reporting costs by up to 90%" → "on every figure"
- H2 tiers section: "tier and a source" → "tier"
- `tests/stats.test.js`: comment updated — claim is FALSE (0 rows 2026-08-26)

**Tests:** 39 → 41 (+2: source-claim full-file scan, offers-visibility guard)

## [1.1.0] — 2026-08-18

### Stats row correction (backlog #65)

**Problem:** Three of four hero stats were wrong.
- `100,000+` devices: overstated by >10× (actual universe ~4 000–5 000 PCF documents, DB has 10)
- `452+` categories: stale (actual: 536 via `SELECT COUNT(*) FROM eco_product_categories`)
- `46` electricity grids: off by one (actual: 47 distinct countries with `valid_to IS NULL`)
- `100% of figures carry a tier and a source`: source coverage unverifiable (0 label snapshots; `co2_manufacture_source_url` nullable)

**Changes to stats row:**
- Tile 1: replaced `100,000+ devices in the CO₂ database` with `EPREL · SCIP · Ember / EU registries the engine reads directly — not data you type in` (no numeral)
- Tile 2: corrected `452+` → `536+` product categories
- Tile 3: corrected `46` → `47` national electricity grids
- Tile 4: narrowed to `100% of figures carry a tier` (removed "and a source" — unverifiable)

**Step 4 sweep:** Only one occurrence of `100000` found in the repo — the corrected stat tile. No occurrences in meta, OG tags, sitemap, or any other file.

**Step 3 — drift prevention:** Added `tests/stats.test.js` (4 tests) that ties HTML `data-count` values to verified constants with inline SQL queries and dates. Any HTML edit to those values now trips the test suite.

**Tests:** 35 → 39 (+4 stats integrity tests)

## [1.0.0] — 2026-08-06

### Phase 1 — Static site deploy (Wix migration)

**Site content**
- Added `public/index.html` — full ECO360 company website in a single file (eco360-site-v1.html, designed by Jorma)
- Added `public/og-image.png` — Open Graph image (1200×630)
- Added `public/robots.txt` + `public/sitemap.xml`

**Infrastructure**
- `vercel.json`: security headers — CSP, HSTS (2 years + preload), X-Frame-Options: DENY, X-Content-Type-Options, Referrer-Policy, Permissions-Policy
- `vercel.json`: 301 redirects from Wix-era paths — `/platform`, `/about`, `/blog/*`, `/co2-tools`, etc.
- `cleanUrls: true`, `trailingSlash: false`

**Accessibility (Lighthouse 100/100)**
- Raised `--dim2` CSS variable from `#5E7186` → `#7A92A8` (contrast ratio 4.5:1+ for WCAG AA)
- Added `<main>` landmark element wrapping all page sections
- Changed footer heading levels `<h4>` → `<h3>` (no level skipping from h2)

**Deployment**
- Vercel project: `jyriroselius-clouds-projects/eco360-webpage`
- Live at: https://eco360-webpage.vercel.app
- DNS eco360.ai not yet pointed here — Wix still active

**Tests (35 Vitest)**
- `tests/html.test.js` (12): DOCTYPE, lang, viewport, OG tags, `<main>`, heading order, html-validate errors
- `tests/headers.test.js` (9): CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy
- `tests/redirects.test.js` (14): kaikki Wix-era 308-ohjaukset + root 200
- HTML validity fixes: 7× raaka `&` → `&amp;`, `<button type="button">`

**Pending before DNS migration (Phase 2)**
- UNVERIFIED CLAIMS comments in `index.html` to be reviewed by Jyri
- Safari + Firefox cross-browser testing
- DNS eco360.ai → Vercel via Cloudflare (do NOT cancel Wix first)

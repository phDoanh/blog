# Site behavior inventory

Unit 01 records behavior; it does not repair v4. **Every case below starts NOT RUN.**
The 30 December 2026 ownership audit supplies historical observations, not test results
for this checkout. A case ID names a contract, not necessarily a test title. Map each
executed assertion to its ID and variant; leave uncovered variants explicitly unverified.

## Reference builds

Build independently into empty outputs. Verify the code commit and content gitlink
before each build. Never combine one row's code with another's content and call it a
reference. LIVE means a local reconstruction of the recorded deployment, not a request
to the public site.

| Label | Software   | Editorial input                  | Use                                                                                                                                                             |
| ----- | ---------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V4    | `b515f52d` | `1eca7452`                       | Development baseline. Audit counted 24 eligible Markdown inputs, not 24 generated routes.                                                                       |
| LIVE  | `be46ac80` | `fb20e395`                       | Last observed Pages release. Audit saw 21 index entries including index and tag notes.                                                                          |
| HIST  | `d3db5936` | Synthetic fixtures at `e9b48262` | See links interaction probe only. Original gitlink `1d340ac0` supplies only the required `.obsidian/snippets/img.css` build dependency, not notes. No mock CSS. |

Resolve and record full SHAs. The audited V4/LIVE trees differed only at the gitlink.
Compare their source-derived manifests, including the added
`best-practices/git-rebase-force-push`, its `.vi` variant and
`system-foundations/debian-path` on V4. Check reciprocal language links, labels,
`lang` and `updated`. Never use the difference between two counts as route proof.

Label fixture builds separately (e.g. V4 + synthetic). For future V5 comparisons use
the **same** approved content, CMS revision or fixture digest on both sides. An
unavailable reference is BLOCKED, not replaced with synthetic content. Use disposable
profiles, a case-sensitive loopback server at `/blog/`, extensionless URLs and real
404 responses. Exercise direct entry, refresh and SPA navigation including Back/Forward.
Keep browser, machine, fonts, network and viewport fixed per pair. Record external
substitutes; they cannot verify a real integration. No public writes or real reader state.

## Fixture key

Paths below are relative to `/blog/`; synthetic input lives under `tests/site/fixtures/`.
Use English UI with article-specific languages. Do not add synthetic records to real content.

- **A**: nested Japanese Alpha, `guides/alpha`, body `ALPHA_BODY_V1`, alias `old-alpha`,
  tags `explorable`, `systems`, `Beginner`, `GenAI`. **B**: Vietnamese Beta,
  `guides/beta`, tag `systems`. **C**: Gamma, `notes/gamma`. **D**: isolated Delta,
  `notes/delta`. A → B → C → A; newest to oldest A, B, C, D.
- **Lists and paths**: home, `guides/`, `guides/lesson-01` through `guides/lesson-07`,
  `tags/systems`, `Case/Legacy-Note`, `best-practices/git-rebase-force-push.vi`.
  **Special pages**: `resources-hub`, `bookmarks`, `offline`, `admin/index.htm`, 404.
- **Withheld**: `notes/withheld.md` (false), `notes/unflagged.md` (missing flag),
  `templates/ignored.md` (true but ignored), `private/attachment.txt` (private-only).
  Probe both paths and markers: `NOT_FOR_SITE`, `UNFLAGGED_BODY`, `IGNORED_BODY`,
  `PRIVATE_ATTACHMENT`. Keep CMS controls `CMS_ENTRY` and `CMS_CONFIG` distinct.

## Acceptance cases

Each section specifies the candidate target, not a claim that v4 meets it. Save the
named evidence **before and after**. P0 blocks trust, publication or reader-state
safety; P1 denotes required parity. Both must pass for final acceptance. “Variant”
means additional controlled input or a real reference example, not an assumption
that the base synthetic fixture contains it.

### Eligibility and data

- **EL-01 (P0, build + HTTP)**: Include A (boolean true) and B (literal string
  `"true"`). Reject all four withheld paths and markers across emitted files, index,
  feeds, sitemap, graphs and served responses. Compare approved media and unlinked
  reviewed CMS entry/config against an allowlist. Variant: conflicting draft/publish
  must be held for review, not silently staged. Save source-to-output manifest and
  scan hits. A private attachment inside an ignored folder does not prove protection
  outside it: repeat with a private-only asset in an otherwise allowed directory.
- **EL-02 (P0, config + output)**: Check ExplicitPublish, `analytics: null`, no tracking
  requests, `en-US`, `ɓlog×ɗoanh`, `phdoanh.github.io/blog`, modified date precedence
  (frontmatter, git, filesystem) and nonempty-only index. Compare all eight ignores:
  `templates`, `.obsidian`, `README.md`, `LICENSE.md`, `_infio_prompts`, `.infio_json_db`,
  `.github`, `private`. Save policy diff, index keys, date probes and request log.

### Paths and discussions

- **PA-01 (P0, manifest + browser)**: Map source → old/new slug, aliases, heading IDs,
  fragments and discussion key. Follow `old-alpha` to A's body. Open mixed-case
  Legacy Note, `tags/Beginner`, `tags/GenAI`, Guides, the `.vi` route and A's
  `計算例` heading using the frozen old fragment. Include Unicode path and hard-coded
  anchor variants. Reject collisions, loops, broken fragments or a generic 200 shell.
  Save redirect chain, resolved URL, body identity and target element.
- **PA-02 (P0, integration)**: Compare Giscus URL key and known thread ID before/after
  navigation, repo/category IDs, Announcements, top input, placement, reactions and
  both themes. Save sanitized configuration and read-only thread match. A redirect
  or mocked frame alone cannot establish discussion continuity. Never post.

### Article rendering

- **AR-01 (P1, browser)**: On A and B compare localized body text, shortest internal
  link destination, external new tab, JavaScript highlighting, KaTeX, bell callout,
  reading time and modified date. Compare real Japanese/Vietnamese Git articles too.
  Use variants for lazy media, embeds, plain Markdown and adjacent lines
  (`strictLineBreaks: true` target). Save ordered DOM excerpts, link attributes,
  media requests and screenshots. Reject raw math, lost breaks or wrapper reordering.

### Navigation and discovery

- **NA-01 (P1, browser)**: Search Alpha and `#systems` on desktop and mobile. Open a
  result and traverse history; compare title, breadcrumbs, TOC targets and dynamic
  Garden previews. Explorer starts collapsed, retains expanded folders on reload
  and shows folders and explorable A, not unmarked B. Save result IDs, route history,
  focus and expanded state. Searching withheld markers must not find a note.
- **NA-02 (P1, browser)**: With seven lessons present, capture Recent Articles on A
  then B. Compare newest eligible same-directory siblings, at most five, no current
  article, C or tag chips. Follow the remaining-items link to Guides. Save ordered
  hrefs and destination; reject stale results after SPA navigation.

### Design and accessibility

- **DA-01 (P1, visual + interaction)**: Capture A, lists and Resources Hub in light
  and dark at 1440×900, 390×844 and 360×800, plus widths 799/800/801 and
  1199/1200/1201. Compare computed typography, palettes, desktop Dappled Light,
  handwritten text, Beginner and GenAI. Include Intermediate, Advanced, Expert,
  challenge/hint/clear alongside bell, and audio variants. Hide `explorable` from
  visible tags and every tag on Resources Hub. Save screenshots and style samples.
- **DA-02 (P1, browser)**: On a long article use keyboard and touch for reading mode,
  TOC, scroll progress and back-to-top. Record focus sequence, scroll position,
  accessible names, English strings and footer hrefs. Reject trapped focus,
  inaccessible controls, duplicated responsive actions and obscured content.

### Article tools

- **AT-01 (P1, browser)**: Navigate A → B repeatedly and resize. Decode share URLs,
  verify current article and copy feedback with one dropdown and no accumulating
  listeners. Save payloads and listener counts. Check Edit against the original
  path, e.g. `admin/index.htm#/collections/Case/entries/Legacy-Note`; preserve
  `.vi`. Exclude home, folder indexes, tags, contribution, beyond-code and Resources
  Hub. Fetch CMS entry and reviewed config; save statuses and identities. Real CMS
  sign-in/write rehearsal requires separately authorized staging, never this suite.
- **AT-02 (P1, stub + browser)**: Provide more than 20 distinct contributors plus a
  duplicate; verify unique avatars, source-file history/blame links, desktop limit 5
  and mobile limit 20. Replay empty, delayed, failed and stale-after-navigation
  responses. Article remains readable; old authors must not replace new ones.
  Save rendered IDs and request counts separately from server-side traffic.

### Resources Hub

- **RH-01 (P1, browser)**: On `resources-hub` exercise `tabulator` (2 rows) and
  `tabulator-resources-hub` (26 rows) separately. Verify wrapper handling, column
  filters, sort, links, mobile collapse and pagination: 10/25/50 yield 3/2/1 pages
  for 26 unfiltered rows. Return by SPA; no duplicates or shared filter state.
  Save row IDs, page counts and screenshots. `PLAIN_TABLE` stays native. Block the
  loader and require readable native data; a wholly unmarked page needs no library.

### Metadata and outputs

- **MO-01 (P1, HTML + HTTP)**: Diff home, A, B and nested legacy Head: one canonical,
  language, author, tags, JSON-LD, OG images and root exclusion, working nested
  favicons, one active manifest. Save parsed head, manifest scope, robots, media
  statuses and a genuine unknown-route 404 with a working home link. Distinguish
  a static manifest copy from an active link.
- **MO-02 (P0, build)**: Compare eligible sitemap, redirects, full-HTML RSS and
  `static/contentIndex.json` with source manifest. Parse dates used by Garden from
  native candidate index data. Require nonempty valid search data. Add a variant
  with over 30 eligible feed items to prove the 30-item cap and order. Save parsed
  URLs, item IDs, body samples and date diff; no withdrawn slug in derived output.

### Garden and offline

- **GO-01 (P0, browser)**: Plant absent on home, tags and folder indexes. Add D then
  A, reload and compare two tabs: two distinct entries, A first, correct count, tag
  policy and dynamic previews. Remove A; D survives. Distinguish Your Garden
  (`bookmarks`) from `offline`. Save event sequence, list IDs and synthetic state.
- **GO-02 (P0, real Chromium worker)**: Start fresh at `/blog/guides/alpha` without
  home. Record registration URL, scope, controller, UI save message, acknowledgment
  and cache key. Disable HTTP cache, disconnect, close the tab and open Garden and
  Alpha in new tabs in that context. Require index, styles, scripts, correct list,
  `ALPHA_BODY_V1`, worker provenance and zero successful origin fetches. Separately
  issue a correctly prefixed worker request in a clean run. Neither proves the other.
  Save worker trace, cache inventory and response bodies.
- **GO-03 (P0, fault variants)**: Contrast document vs SPA fetch, uncached offline
  fallback vs connected 404, slow network, blocked worker dependency, invalid index
  and 99/100/101 cache keys including essentials. Require a usable offline shell,
  explicit unavailability and preserved saves. Capture response source and eviction
  order. Exercise each Plant row separately on A with D already saved.

| P0 case | Fault or action                                            | Required outcome; retain storage, events, UI and cache timeline                                                                                                                                                                   |
| ------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PL-01   | Cancel confirmation                                        | No save, membership change or cache request.                                                                                                                                                                                      |
| PL-02   | Reject local write                                         | Report failure, no new active save or offline success; D intact.                                                                                                                                                                  |
| PL-03   | Delay worker reply                                         | Exactly one durable save and membership change; no premature offline success.                                                                                                                                                     |
| PL-04   | Absent worker, timeout, failed fetch or failed cache write | One save across reload, tabs, list and graph. Show “Saved, not available offline” and Retry; no endless loop.                                                                                                                     |
| PL-05   | Retry fails twice then succeeds                            | Retry only download. One identity, no extra membership event. Prove A's body in a fresh offline tab.                                                                                                                              |
| PL-06   | Remove during retry; deliver stale success                 | No resurrection, badge or orphan copy. D unaffected.                                                                                                                                                                              |
| PL-07   | Evict A; separately fail refresh of a usable copy          | Keep bookmark, reconcile missing copy and offer Retry. Retain a still-readable prior copy.                                                                                                                                        |
| PL-08   | Same origin V4 → V5 → V4 with old/new tabs                 | Preserve `quartz-bookmarks`, `graph-visited`, unknown identities and recoverable originals. Repeat mapping without duplication, verify controller handoff and rollback without clearing storage. A slug is not proof of download. |

### Two custom graphs

- **GR-01 (P0, browser)**: Plant only D. Garden shows D and zero edges. On A the
  restored See links shows A, outgoing B, incoming C and permitted tags, never D
  or `explorable`. Compare sorted node and edge IDs and actual click destinations,
  not force-layout coordinates. Save datasets per mount. V4 absence is expected;
  compare placement and controls with HIST, require restoration on V5.
- **GR-02 (P1, desktop + touch)**: Open, focus, hover where supported, drag, zoom,
  close by button and Escape. Change theme, resize and navigate rapidly while
  initialization is delayed. Verify focus return, separate owners, no stale draw
  or swapped datasets. Disable graphics and follow Open Garden. Save interaction
  trace, active canvas counts and teardown evidence.

## Known-fail ledger and controls

These are audit leads and reference findings, **not blanket expected failures**. Match the
exact build, case, symptom and evidence before classifying a reproduced failure.
Never carry a v4 exception into candidate acceptance.

| Issue | Prior observation or source risk                                                                                                      | Recheck and disposition                                                                                                                                                                        |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KF-01 | LIVE nested Rails visit had no worker at completion; home activated one. V4 registration is relative and save/remove omit the prefix. | GO-02, PL-03–07: isolate registration, addressing and readable copies; unit 05. No prior full offline-cycle result.                                                                            |
| KF-02 | V4/LIVE omit See links; both scripts target shared containers. LIVE showed two Garden canvases, one zero-size.                        | GR-01/02: log disabled control separately from renderer failure; unit 06.                                                                                                                      |
| KF-03 | LIVE recorded four resource entries for one contributor URL. Share resize cleanup is a source risk, not a measured leak.              | AT-01/02: count actual requests and retained listeners separately; unit 04 parity, later measurement.                                                                                          |
| KF-04 | Marker transform expects siblings and may hide native tables before setup.                                                            | RH-01: reproduce loader and wrapper variants before declaring failure; unit 04.                                                                                                                |
| KF-05 | Both real V4 and LIVE list `tags/Expert` in the index, RSS and sitemap without emitting HTML: no indexed note bears the Expert tag.   | MO-02: the default audit fails. Only on those frozen references, `--v4-reference` labels `missing-indexed-route:tags/Expert` as a known issue, not a pass. Never use this flag on a candidate. |

Run negative controls on independent disposable copies. First show the healthy input
reaches the assertion; require each mutation to fail **for the named reason**, not
from an unrelated crash. Keep clean and mutated reports. These are planned probes:

- **NC-01**: Delete required Alpha output without changing the expected manifest.
  Require missing route/body failure even if the server returns a fallback 200.
- **NC-02**: Inject a withheld marker into public HTML, then independently add a
  private-only attachment. Require leak detection by marker and path respectively.
- **NC-03**: Redirect `old-alpha` to B, then corrupt the search index in a separate
  copy. Require wrong identity and parse failures, not merely an HTTP check.
- **NC-04**: Deny a required worker dependency or substitute fallback HTML for A.
  Require the offline-readiness probe to reject the copy even with a saved slug.
- **NC-05**: Pair a manifest with a stale editorial SHA. Reject the mismatch before
  comparison; event ordering and publication rehearsal belong to unit 02.

## Replay from an integrated harness checkout

Use the Node version in `.node-version` in a disposable checkout with the unit 01
harness, V4 software and a fresh output directory. Run from the repository root
in the same shell. These commands describe a replay, not recorded results.

`npm ci` with dev dependencies installs the exact `playwright` devDependency
(`1.65.1`) from `package-lock.json`, **not** the Chromium headless shell.
Use only the project-local CLI below, never a global or auto-installing runner.
On Linux, provision Chromium's system libraries and fonts before local replay.
Only on an ephemeral GitHub Actions runner, use
`./node_modules/.bin/playwright install --with-deps --only-shell chromium`
instead of the local browser install below to install system packages too.
If the runner, browser or prerequisites are unavailable, stop as BLOCKED.

```sh
export TZ=UTC
unset SITE_REF SITE_DIR SITE_PORT
npm ci
./node_modules/.bin/playwright install --only-shell chromium
npm test
node --test tests/site/server.test.mjs tests/site/audit.test.mjs
npm run quartz -- build --verbose -d tests/site/fixtures -o public
node tests/site/audit.mjs public --fixtures
AUDIT_FIXTURE_OUTPUT=public node --test tests/site/audit.test.mjs
node tests/site/server.mjs public 4173
```

Inspect `http://127.0.0.1:4173/blog/`, then stop the manual server before browser
execution. The config starts its own server and does not reuse a running one.
Type-check the harness separately from the repository-wide check. Confirm
discovery lists tests before running the full synthetic suite.

```sh
./node_modules/.bin/tsc --module nodenext --target esnext --strict --skipLibCheck --types node --noUnusedLocals --noUnusedParameters --noEmit tests/site/*.mts tests/site/playwright.config.ts
./node_modules/.bin/playwright test --config tests/site/playwright.config.ts --list
./node_modules/.bin/playwright test --config tests/site/playwright.config.ts
```

## Historical probe replay

Run from the integrated harness root in Bash after the setup above. Use its
locked runner and browser, not a CLI from the historical tree. Set `HIST_ROOT`
to a fresh disposable checkout of the historical code with no initialized
content submodule. Set `CONTENT_REPO` to a local content repository containing the
original gitlink commit. The import at `quartz/styles/custom.scss:3` requires the
exact CSS blob below. Stop if unavailable; never substitute styles or original notes.

```sh
(
  set -euo pipefail
  export TZ=UTC
  unset SITE_PORT
  : "${HIST_ROOT:?absolute historical checkout path}" "${CONTENT_REPO:?local repository path}"
  test "$(git -C "$HIST_ROOT" rev-parse HEAD)" = d3db5936afe473e843d79a9e9459c8e4bd69b6f0
  content_sha=1d340ac0d5d6e6ef891859c007ebc18d81b08fe4
  css=.obsidian/snippets/img.css
  test ! -e "$HIST_ROOT/content/.git"
  test ! -e "$HIST_ROOT/content/$css"
  mkdir -p "$HIST_ROOT/content"
  git -C "$CONTENT_REPO" archive "$content_sha" -- "$css" | tar -x -C "$HIST_ROOT/content"
  test "$(git hash-object --no-filters "$HIST_ROOT/content/$css")" = e4616e684ac45fa94a737163fe024cb4303bcf40
  git archive e9b482627744b67a3e86ef36e523c1b6cee3d546 -- tests/site/fixtures | tar -x -C "$HIST_ROOT"
  (cd "$HIST_ROOT" && npm ci && npm run quartz -- build --verbose -d tests/site/fixtures -o public)
  SITE_REF=hist SITE_DIR="$HIST_ROOT/public" ./node_modules/.bin/playwright test --config tests/site/playwright.config.ts garden-baseline.spec.mts --grep 'Garden graph controls; See links enabled \(HIST\)$'
)
```

## Execution record and stop conditions

Keep one record per case, reference, variant and environment outside published output:

| Field        | Capture                                                                                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity     | Run ID, case ID, severity, timestamp, reference, software/content/CMS SHAs, fixture digest, output ID, previous good artifact.                                                                  |
| Reproduction | Command, exit code, test title or manual steps, route, input/fault, browser revision, runtime, OS, viewport, theme, network, profile, cache and substitutes.                                    |
| Comparison   | Actual baseline observation, candidate target, actual candidate observation, difference, status, known issue ID or none, separate infrastructure error or none. Use null for unobserved values. |
| Evidence     | Before/after artifact paths, diff, logs, traces, reviewer disposition, recovery and next gate. Redact secrets, private text and personal histories.                                             |

Record frozen install, utility tests, type/style check and build separately. Discovery
with `--list` is not execution. Reconcile IDs to actual
results; report PASS, FAIL, KNOWN-FAIL, BLOCKED and NOT RUN counts separately.
PASS requires asserted evidence. A reproducible product mismatch is FAIL unless
reviewed and matched to the ledger; KNOWN-FAIL still records the failed assertion.
An unavailable browser, build input, test server, required service or toolchain is
BLOCKED, not a product diagnosis. A deliberately injected outage is test input,
not infrastructure failure, if the healthy control worked.

Stop on reference drift, unavailable environment, empty discovery, broken control,
unexplained deviation, withheld leak, unmappable identity or unsafe state loss.
Preserve raw evidence; do not regenerate expectations to hide differences. Stop
after three failing checks on the same issue at the latest. Hold acceptance for
unverified required integrations or rollback requiring a reset. Escalate decisions
before changing scope. No release, dependency change or runtime edit follows from
this inventory.

# Booking simplification and shared metadata: draft review

Historical pre-release review: 3 December 2026. The reviewed changes were released on 4 December as merge `773b85a`; see the [production release record](pr16-production-release.md). No remote migration, reset, synthetic booking or test announcement was performed.
Baseline main: `2193e1a7f35c3228f8c7e77872a81bda5dd9fb98`. Read-only production verification matched its normalized `web/app.js` exactly.
Active production Worker version: `6403ac88-d8a3-4c17-b198-5a3354b6c2df`, `guildbase-api`, D1 `guildbase`.
The active version has `TELEGRAM_ENABLED=true`, `TELEGRAM_CHAT_TYPE=channel`. These settings and the existing private guild destination remain untouched.

## Changes and invariants

The weekly proposal cap is removed, rather than increased. The quota module, SQL checks, usage calculations, API fields, UI counter and quota-only session calls are gone.
Old `PROPOSAL_*` variables in ignored local configs are harmless and ignored; tracked examples omit them. No migration or audit/history rewrite is required.
The account test creates ten proposals with the same account, including simultaneous different-slot creation, replay, cancellation and occupied-slot rejection.
Ownership, CSRF, capacity, unique seats, atomic commands/outbox, revision checks, reconfirmation and all F01-F07 Telegram protections remain tested.
Fourteen daily 21:00/23:00 Rome departures and the exclusive departure-plus-one-hour expiry remain unchanged, including DST and midnight replacement.

Initial account loading still checks the real session. The final targeted review adds a dedicated absolute-expiry timer, visibility/operation checks and response-generation fencing; an API 401 clears rendered personal state before body parsing. See [the review findings and regressions](session-expiry-review.md).
Logout, account switching and expiry discard in-memory auction state. Initial/reload session calls, account preference writes and server authorization remain authoritative.

## Acquisition audit

| Journey | Existing acquisition and retained behavior | Change |
| --- | --- | --- |
| Cold app load / reload | Public site, player mapping, dungeon catalog, service config; account session and current agenda; local assets/images | Public conditional revalidation and concurrent request coalescing; account/agenda stay `no-store` |
| Navigation | Characters, feed, profession ranks, recipe definitions and catalogs already live in browser memory | No new Blizzard calls; revisiting Smazzi within 60 seconds reuses account-local state |
| Character / equipment details | Render stored observations; local race/class/profession assets; optional cached media URL for equipment | Preserve lazy equipment thumbnails, dimensions and fallback; forward static asset validators |
| Recipe / reagent search | Filters published craftables locally; learned recipes and crafters come from current observations | No Worker or static-definition lookup per keystroke; text-only recipe display retained |
| Auction search | Authenticated Worker; D1 member/session checks, shared item search/quotes/icons; Forever AH batched prices | Same provider and 15-minute quote checks; browser can reuse public icon bytes privately for one day |
| Proposal / reservation / cancellation | Authenticated transactional D1 batch, command/audit and outbox, returned agenda used directly | Remove the extra post-success `/account/session` and its quota queries |
| Agenda refresh | Authoritative `no-store` API read; mutation responses already reused | Remove quota-only `/account/session` after each refresh; no booking availability cache introduced |
| Hourly scan | OAuth then roster, character/profile, equipment, professions/learned recipes and statistics | Schedule remains `17 * * * *`; dynamic datasets still fetched |
| Optional static enrichment | Existing shared recipe, item and media dictionaries in recovered collector state | Extend their refresh/retention and partial-failure handling; no additional cache/database |
| Telegram delivery | Durable transactional outbox, latest committed bookings, one message, bounded retry/lease/ambiguity handling | No delivery change; no real messages used in verification |

Concrete redundancies were the quota-only session request after every agenda/mutation, dropped asset validators at the Worker boundary, short media TTL, and pruning static definitions before their 30-day refresh.
The public snapshot previously lost upstream validators: production `/app/data/site.json` returned `no-cache` without ETag. The new proxy forwards conditional headers and preserves ETag/Last-Modified/304 without forwarding cookies or Authorization.
D1 housekeeping still runs through the established API cleanup path; statement counts below include that overhead. Changing its scheduling was outside this focused change.

## Static metadata policy and privacy

The three existing dictionaries (`item_media`, `craftable_recipe_details`, `craftable_item_details`) remain keyed by stable item/recipe IDs, exclusively `static-forever-eu` / `en_US`.
They are not account caches. No new namespace, provider, locale or duplicate metadata store is introduced. Existing cached definitions were already acquired in this scope.

- `metadata_refresh_days=30`: successful definition/media checks are reused until expiry. Media previously refreshed after seven days; recipe/item definitions already used 30 days.
- `metadata_failure_retry_seconds=86400`: missing, invalid, partial and failed metadata checks back off. Configuration is bounded to prevent rapid retries.
- Existing per-enrichment request budgets (256 by default), five-second request timeout and 90-second phase budget remain. Source auth/rate/server failures stop the phase; there is no blind retry loop.
- `checked_at` records the attempt. `observed_at` records a valid observation and is preserved on failure. Legacy successful `checked_at` is promoted before a failed refresh advances it.
- Incomplete recipe structures never erase known reagents/output. Missing optional names/quality do not erase valid fields. A genuinely changed crafted-item ID does not inherit the previous item's name/quality.
- `metadata_retention_days=90`: only allowlisted non-personal definition fields qualify. Nested reagent fields are also allowlisted. Personal ownership, learned-recipe membership, crafters and character links do not enter these caches.
- Cloud collection caps static state age at 83 days plus seven-day artifact expiry (90 total). Personal observations keep the existing 23-plus-seven-day maximum of 30 days, including field-level pruning and artifact deletion. Static retention never extends personal TTL.
- A failed refresh cannot extend the age of a previously valid static observation. Only referenced IDs are acquired; unreferenced definitions eventually expire. Stopping collection does not prevent artifact expiry.

Items referenced by current equipment and currently learned recipes drive bounded acquisition. No full-library crawl or image mirror is added.
Local race/class/profession assets, including Skyborne 95, stay intact. Equipment retains verified Forever media URLs, `loading=lazy`, explicit dimensions and compact fallbacks.
Recipes remain text-only instead of adding hundreds of speculative media requests. Auction thumbnails retain the existing shared D1 cache and pacing; a five-second optional-image wait prevents a removed/stalled image blocking the queue indefinitely.

## HTTP and account boundaries

Public JSON uses browser `no-cache` (revalidate), not `no-store`, and a small in-flight-only promise map. Resolved JSON is not persisted in that map.
Public Worker assets/config/snapshots use `public, no-cache`; asset ETags/Last-Modified are preserved and conditional headers forwarded.
Pages retains its content-versioned CSS/JS query strings. Worker HTML stays `no-store`; unversioned assets revalidate on update.
The tests change both the snapshot and JavaScript generation and verify the next reload receives them.

Sessions, CSRF, preferences, transactions, favorites and booking availability remain `no-store`; there is no service worker, offline account cache, KV or new storage service.
Auction icon bytes contain only public game art: `private, max-age=86400` permits browser reuse but forbids shared HTTP caching; server requests still require guild membership.
Smazzi's recent-tab reuse is memory-only, scoped to the current account and 60 seconds. Reload and explicit **Aggiorna prezzi** still check the server; another device's favorites appear on reload/refresh, or a tab revisit after that minute.
Provider source timestamps, stale quotes, timeout recovery, market 18 / Blizzard house 110 and shared 15-minute policy are unchanged.

## Measurements

The measurements below were captured at `1a9a363`, before the targeted session-expiry follow-up. All comparisons use identical local fixtures and Edge, never synthetic production writes. Timings are one-pass observations, not latency guarantees or production forecasts.
HTTP body bytes below are uncompressed fixture payloads, excluding headers/TLS. Cold timing includes browser initialization/network-idle waits.

### Cache-enabled public browser, phone width 390

`tests/cache-browser.cjs` uses real browser HTTP caching with no request interception; interception would disable that cache.
Both source revisions use the same ETag-capable fixture host. A separate changed-release reload verifies fresh code and data.

| Phase | Before / after Worker requests | Before / after body bytes | Before / after UI ms |
| --- | --- | --- | --- |
| Cold load | 21 / 21 | 295,283 / 293,949 | 1,446 / 1,507 |
| Warm reload | 21 / 21 | 295,283 / 14,855 | 664 / 657 |
| Seven tab changes | 7 / 7 (images only) | 207,053 / 0 | 722 / 730 |
| Character/equipment details | 0 / 0 | 0 / 0 | 122 / 137 |
| Four recipe/reagent searches plus tab entry | 2 / 2 (images only) | 59,158 / 0 | 287 / 286 |
| Updated release reload | 21 / 21 | 295,283 / 108,056 | 698 / 680 |

Warm reload returns 18 not-modified responses after the change, versus none before. Warm image response bodies fall from 132,189 bytes to zero; navigation and recipe image bodies also become zero.
Conditional requests remain requests: no reduction in Worker invocations is claimed for this public-cache benchmark. Neither local cache test makes Blizzard, Forever AH or Telegram calls.

### Isolated authenticated HTTPS journey

`tests/accounts-browser.cjs`, same two identities plus second-device context, channel fixture, scripted interactions and source overrides:

| Aggregate | Before | After |
| --- | ---: | ---: |
| Worker requests | 670 | 638 |
| `/account/session` requests | 48 | 22 |
| D1 SELECT statement executions | 814 | 610 |
| D1 mutation statement executions | 1,972 | 1,618 |
| Mock Blizzard OAuth/profile calls | 12 | 12 |
| Mock Forever AH calls | 21 | 21 |
| Mock Telegram calls | 5 | 5 |
| Whole journey time | 28,731 ms | 28,539 ms |

These are local adapter statement executions, not Cloudflare billed rows, and include fixture setup/housekeeping. The browser harness routes upstream fixtures, disabling normal browser HTTP caching: its roughly 2.50 MB image transfer is unchanged and is not evidence against/for browser cache savings.
The cache-enabled test above measures that behavior separately.

Authenticated booking stage: four requests / 14.2 ms summed Worker handling before, three / 10.3 ms after (a mutation no longer requests quota/session).
Auction journey stage: 41 requests / 49.7 ms summed Worker handling before, 38 / 34.1 ms after. These exclude deliberate mock delays/browser waits and are not user-facing or real-provider latency.
The journey covers cold lookup, repeated/cache-hit lookup and forced stale-provider failure; quotes, observation timestamps, next-search recovery and separate favorites remain correct.
Production authenticated auction latency was not measured: no real user login/session was available for this review-only run. No production provider improvement is claimed.

### Collector: one member, four shared definitions

`python tests/benchmark_metadata.py` supports `--source BASELINE_TREE`. Both versions use the same deterministic in-memory responses, current learned-recipe observation and configuration; no OAuth/network timing is simulated.

| Scan | Dynamic Blizzard requests, before / after | Static requests, before / after | Static hits, before / after |
| --- | --- | --- | --- |
| Cold | 5 / 5 | 4 / 4 | 0 / 0 |
| Warm, one hour | 5 / 5 | 0 / 0 | 4 / 4 |
| Day eight | 5 / 5 | 1 / 0 | 3 / 4 |
| Day 24 after recovered-state pruning | 5 / 5 | 4 / 0 | 0 / 4 |
| Expired at day 30 | 5 / 5 | 4 / 4 | 0 / 0 |

Fixture CPU time was under 1 ms after initialization; it cannot estimate external scan duration. Existing [production maintenance evidence](maintenance-2026-12-03.md) already showed a warm scan with 69 data requests and a 30-second collection step, zero HTTP 429; this draft does not claim that cache reuse was absent before.
Read-only production checks during this review: app.js 200, 90,350 bytes, 194 ms, baseline source matched; public snapshot 200, 479,426 bytes, 285 ms, 17 members / 377 craftables. These single public GETs are baseline evidence, not an authenticated cold/warm comparison.

## Verification and reproduction

- 75 Python tests and 111 JavaScript tests pass after the targeted session review, including all retained Telegram audit regressions, capacity/concurrent booking tests and more-than-six proposal creation.
- Public browser acceptance passes at 320/390/1440 pixels in both themes, including recipe/crafter/reagent search, preference reload, class gradients, partial freshness and Skyborne fallback.
- Isolated HTTPS channel acceptance passes with denied consent, two accounts, cross-device preferences, blocked third-party cookies, bookings, reconfirmation, shared Telegram message updates, grace/expiry/rollover, auction timeout/failure recovery, favorites and logout-all.
- New normal-run browser checks verify no quota session call after agenda refresh, rapid Smazzi revisit without another favorites request, local expiry clearing and API-401 clearing.
- Cache-enabled browser checks pass for warm revalidation, unchanged navigation/local filtering and updated asset/snapshot delivery.
- Both builds, public path/allowlist validation and whitespace checks pass. No migrations are added or applied.

Run the README Python/JavaScript commands, `node backend/build.mjs`, `python scripts/build.py`, `python scripts/validate_site.py`, then browser tests with the existing ignored Playwright installation in `NODE_PATH`:

```powershell
$env:NODE_PATH = "C:/Users/MatteoB/Projects/GuildBase/artifacts/integration/browser-tools/node_modules"
node tests/browser.cjs
$env:QA_TELEGRAM_TYPE = "channel"
node tests/accounts-browser.cjs
node tests/cache-browser.cjs
python tests/benchmark_metadata.py
```

For comparisons, use an ignored baseline checkout/copy of `2193e1a`, set `QA_SOURCE_ROOT` to its absolute path for both browser scripts, and pass that path with `--source` to the metadata benchmark.
`QA_METRICS` and `QA_CACHE_METRICS` optionally save aggregate JSON to ignored artifacts. Remove `QA_SOURCE_ROOT` for the proposed version. Keep extra regression checks in a normal authenticated browser run without `QA_METRICS`.

## Review-only rollout / rollback

1. Review the separate quota, metadata, frontend and documentation commits in the draft PR. No production workflow is dispatched by this branch; the collector/Pages job is restricted to the default branch.
2. After separate release authorization, recheck current main and the personal production Worker/D1 bindings. No schema migration, data transfer or booking reset is needed. Keep the existing Telegram enabled/channel settings, destination secrets, disabled test delivery and OAuth callbacks unchanged.
3. Run the existing production Worker build/deployment procedure and publish Pages/collector through the existing hourly/manual workflow. Confirm state restoration, no extra static requests on a warm scan, no 429 loop and unchanged personal/artifact cleanup.
4. Perform read-only authenticated smoke checks of Casa/details, learned recipes/crafters, two-account favorites and current calendar. Any real booking or announcement check requires its own normal owner-approved activity; none is part of this draft.
5. Roll back by redeploying the previously verified Worker version and reverting these source commits before the next collector/Pages run. No database rollback is necessary. Old code ignores new metadata timestamps and prunes its caches under its older TTL; all character/booking records remain compatible.
6. A rollback to old code restores its weekly proposal cap, including counts from preserved audit history; accounts that created more than six proposals may be blocked from further creation until that old window resets. Existing reservations are preserved.

No new dependencies, database, external queue, mirror, paid service, per-user request quota or distributed accounting are introduced. Telegram paid broadcasts remain explicitly disabled. No Free-plan billing configuration was changed.

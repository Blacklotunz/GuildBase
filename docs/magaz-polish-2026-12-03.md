# MAGAZ focused polish - 3 December 2026

## Provenance and scope

Started from repository `e8762fb`, runtime release `94c0414`, active production Worker
`9c1a1889-80c6-41f4-8870-02afabc062c4`. UI commit: `7b36016`. Auction recovery commit: `b21ef8c`.
Test-only clock refresh: `3afa9f3`. UI and auction fixes remain separate commits.
The personal Worker/D1 and existing collector/Pages workflow are reused; no schema, provider, market, authentication,
calendar, Telegram, account preference or retention policy changes. Production Telegram remains enabled; isolated delivery remains disabled.

## Interface

- Casa alone uses the compact character card: existing identity/details behavior, prominent level and vertically stacked
  primary profession icons/current skill. Missing values are `?`, with an accessible unavailable label; zero stays zero.
- Cosa combiniamo has compact observed-change rows, one latest-full-feed observation timestamp in Europe/Rome, an
  independent partial-name search and independent level/profession toggles. Entry resets to an empty search and both on.
  Both-off and no-match states explain how to recover and provide a reset. Filtering does not change the full-feed timestamp.
- I ragazzi uses subtle class-color gradients, neutral unknown classes, compact spacing and unchanged read-only details.
  Both themes are checked for normal text contrast of at least 4.5 against gradient endpoints and the base surface.
- Professioni shows one latest-valid observation line with a per-entry freshness qualification. Individual dates are
  removed; stale/missing indicators remain. The latest observation never asserts every character was refreshed together.
- Smazzi uses small local CSS coin graphics, no remote coin assets. English gold/silver/copper denominations remain in
  screen-reader text and price labels. Search results and favorites use the same formatter, omitting unused denominations.

## Auction diagnosis: evidence and limits

The owner could not authenticate during this task. No live signed-in production search, favorite write, cold lookup,
shared-cache hit or stale-refresh journey is claimed as observed for this release. No production cache entries were
removed or aged to manufacture a cold/stale condition. No saved favorites or account preferences were changed.

Read-only direct public-provider timings from this workstation (not Worker stage timings):

| Request | Time | HTTP |
| --- | --- | --- |
| House discovery `/v1/houses` | 482 ms | 200 |
| Partial name `Light Fea` | 1759 ms | 200 |
| Exact name `Elemental Earth` | 1471 ms | 200 |
| Batch market lookup, IDs 17056 and 7067 | 5956 ms | 200 |

The batch identified Forever AH key **18**, Blizzard house **110**, EU real Alliance Auction House. Both sample items
were present with source snapshot `2026-12-03T14:28:17.231739Z`. There is no pooled-EU, Retail, Horde or neutral fallback.
The existing production diagnostic recorded HTTP **503** for `/v1/houses/18/market` at `2026-12-03T00:27:34.298Z`
(01:27 Europe/Rome). This establishes a historical provider failure, not the cause of every reported slow search.
Before inspection, shared sample quotes/house verification were last checked at `2026-12-03T10:39:55.838Z`.
Source: [Forever AH API](https://forever-ah.com/api/); existing provider/Blizzard attribution is retained in the interface.

No production Worker bottleneck was established without authentication. A confirmed client behavior did discard the
last valid result at search start and on network failure; an empty search fallback could also discard it during a provider
outage. The separate recovery fix retains prior results, labels prior-query results explicitly, marks known quotes as
last-known and preserves their original source timestamp. Authoritative no-matches and confirmed no-listings still differ
from lookup failure. Newer successful results replace retained data.

Each auction API operation now has a **35-second total client deadline**, including fetching and parsing the response
body. Superseded searches are aborted; sequence/owner guards still reject late results. The next search remains usable
after timeout. Favorite write timeouts remain unconfirmed writes, not false successes. Provider pacing, 15-minute shared
freshness, bounded backend budget, Retry-After handling, batched price lookup and integer-copper storage are unchanged.
There is no automatic browser retry loop or new per-user quota/accounting.

## Verification

- 68 Python tests and 111 JavaScript tests; Worker/static builds, public-path validation and whitespace checks.
- Real Edge with isolated fixture data at 320/390/1440 px, both themes: filter combinations, latest timestamp independent
  of filtering, zero/missing primary skills, compact Casa versus full personal summary, details from Casa/I ragazzi,
  preserved selection, unknown-class fallback, profession freshness, keyboard controls and no narrow-screen overflow.
- Isolated HTTPS two-account OAuth/browser journey: results/favorite coin graphics with English accessible labels,
  explicit form submission, repeated submits, price snapshots, shared cache behavior, no listings/no matches/unknown,
  provider outage, failed favorite writes, account isolation and stale quotes.
- Controlled browser timeout uses a shortened 100 ms fixture deadline only; production stays 35 seconds. It verifies the
  previous quote/time remains visible during a stall, timeout becomes usable, a subsequent search succeeds, a late obsolete
  response cannot overwrite it, and an unavailable provider's empty fallback is not mistaken for no matches.
- No fixture data or test-specific timeout setting is published. Historical live login/auction evidence is not substituted
  for the authenticated production checks unavailable today.

## Release and remaining check

Production deployment and public smoke results are recorded below. The remaining authenticated
production check is: sign in through `/app/`, submit `Light Fea`, repeat for a shared-cache hit, search `17056`,
`Elemental Earth` and `7067`, then observe a naturally stale quote refresh after its 15-minute check. Record total browser/API
latency and source timestamps without sharing credentials. Verify coin prices in existing favorites without creating
synthetic production writes. Current backend observability cannot attribute every millisecond to ownership/D1/upstream;
no such stage breakdown was invented.


## Production release result

Merged [PR #13](https://github.com/mbarisione/GuildBase/pull/13) as **`a664cdd69ea93749c4ee97b666ce903facae0f8e`**.
Active production Worker: **`d5f60254-7649-4058-87f9-4cde9e2a9bf2`**, verified at 100% deployment traffic.
The [production collector/Pages run 47133165623](https://github.com/mbarisione/GuildBase/actions/runs/47133165623)
completed successfully through the existing personal workflow. No migrations were needed.
Production Telegram remains enabled in channel mode; isolated test delivery remains disabled.

App: **https://guildbase-api.personal-migration.workers.dev/app/**
Public dashboard: **https://mbarisione.github.io/GuildBase/**

Actual public production smoke passed at **320 and 1440 px, both light/dark themes, on both URLs**: combined feed filters,
reset and entry defaults, full-feed observation label, I ragazzi details preserving personal selection, profession freshness,
gradient contrast and no horizontal overflow/JavaScript errors. The public Pages check selected a real roster character
in a disposable browser-local context to verify compact Casa and its details; no account preference was changed.
The signed-out Worker showed the honest empty personal state and gated Smazzi. Neither URL was given fake authentication.
Both published JavaScript sources match the released source after normalizing Windows CRLF versus Linux LF line endings.

Authenticated production cold/cache/stale Smazzi requests, current favorite coin rendering and the signed-in personal
card were **not** retested live because the owner could not authenticate. They are covered by isolated authenticated
fixtures and remain the explicit follow-up check. No production slowness was reproduced or ruled out through those
untested paths. Direct provider timings and the historical 503 are the measured production-related evidence above;
the client quote-retention/deadline fix does not claim a verified backend latency improvement.

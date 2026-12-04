# Blacklotunz contributions - production release, 4 December 2026

App: https://guildbase-api.personal-migration.workers.dev/app/
Pages: https://mbarisione.github.io/GuildBase/

## Provenance and deployment

Reviewed PR #18 head: `9d1429d0461bf11c867df40a3bc22ed5ff7d7ff9`; independently reviewed CI [47351632699](https://github.com/mbarisione/GuildBase/actions/runs/47351632699) succeeded on that head.
Before release, remote main matched `86c59c74aedac0c831453c8097b9e47e0c1cf08d`, and the reviewed PR head was unchanged.
PR #18 was marked ready and merged with merge commit **`99c032de52cbfc9340f77c3ce1af0aae894cdd01`**.
Both original Blacklotunz heads, **`08458a0cc77ad32155942beb901ea666ffdd994b`** (PR #12) and **`0cd03bd3fc324834c3276c4a1dce7f9275a0914f`** (PR #17), remain ancestors with original authorship/history.
GitHub automatically recognized both original PRs as **closed and merged**; no manual closure or attribution replacement was needed. Functional integration, build compatibility and formatting remain separate logical commits.

Production Worker: **`876b1505-bfb1-4d26-90ad-47878b7ae528`**, 100% traffic, deployed at **14:30:04 UTC / 15:30:04 Europe/Rome**.
Verified personal target: Worker `guildbase-api`, D1 `guildbase`. Runtime files matched the reviewed head exactly before deployment; no runtime changes were added during release.
Production Telegram remains **enabled, channel mode**. Isolated test delivery remains **disabled**. No secrets, callback URLs, migrations, data resets, infrastructure or billing configuration were changed.

Read-only canonical fingerprints matched before/after deployment and again after publication for all checked account/session/preference, calendar, history and message-binding records:
nine accounts, 15 sessions, nine preference rows, six groups, 16 reservations, eight proposal instances, six outbox records and 33 command/audit records.
Raw private records were not saved or printed. No synthetic production booking or real test announcement was made.

## First actual combat-stat enrichment

[Release run 47354729449](https://github.com/mbarisione/GuildBase/actions/runs/47354729449), **event `workflow_dispatch`**, source `99c032d`, was created at **14:30:48 UTC / 15:30:48 Rome** and completed successfully.
This was the first collector execution of the new enrichment. Exactly one normal release run was dispatched; no follow-up scan was forced to finish enrichment.
The existing scheduled collector remains unchanged. This manual release run is not presented as evidence of hourly scheduler cadence.

| Observation | Actual result |
| --- | ---: |
| Collector duration | **124 seconds** |
| Roster members | **17** |
| Dynamic data requests | **69**: one roster and 17 each profile, professions, equipment, statistics |
| Static data requests | **213**: 210 crafted-item definitions and three media lookups |
| Total recorded data requests | **282** (excludes OAuth token exchange) |
| HTTP 200 | **270** |
| HTTP 404 | **12**, all expected below-level-10 availability across three characters/four datasets |
| HTTP 429 | **0** |
| Unique currently resolved crafted-item IDs | **341** |
| Items enriched/checked this run | **210**, all successful |
| Available combat metadata | **100**; 84 have nonempty bonus-stat lists |
| Legitimately no equipment combat attributes | **110** |
| Unavailable/incomplete responses among attempted items | **0** |
| Known outputs pending, not yet attempted | **131** |

The 90-second optional-enrichment phase bound left 131 items pending before the 256-request ceiling was reached. Neither limit was increased, and no cache was invalidated.
Subsequent normal collector executions can continue those items. Actual completion time depends on ordinary scheduling, other pending work and provider latency; no immediate completion is promised.
There are also **42 published recipes without a resolved crafted-output ID**. These are separate from the 131 known outputs awaiting combat enrichment and cannot be assigned invented item IDs/statistics.

### Persistence and publication

Previous comparison-state download, new state upload, old-copy deletion, static build and Pages publication all succeeded.
The stored state artifact retained all **210 enrichment flags, statuses and observation/check timestamps** after pruning/serialization. The published item metadata was compared field-for-field with that persisted cache.
Valid non-equipment absence is cached, not retried hourly; unavailable requests retain the existing failure backoff and last-valid observations. Personal and static retention policies remain unchanged.

Actual raw UTF-8 snapshot size, measured consistently without compression: **513,879 bytes before**, **589,941 bytes after**, a **76,062-byte / 14.8% increase**. This compares complete snapshots and includes normal dynamic changes, not solely combat fields.
The snapshot contains 383 craftable recipe entries. Worker proxy and Pages snapshot bytes match.
A separate live warm scan was deliberately not forced. Warm reuse is covered by prior deterministic tests; this release verifies actual cache persistence, leaving the next normal execution to demonstrate live reuse.

## Production acceptance

- Worker app source and published Pages JavaScript/CSS match the reviewed merged source after newline normalization. Content-versioned asset key: **`78862fd4a99d`**.
- Conditional requests for public JS, CSS, snapshot and service config return **304**, retaining `public, no-cache`; account/transaction cache policy is unchanged.
- Normal production entry `/app/#professions/craftables` passes at **390 and 1440 pixels**, in light and dark themes. Combined name/profession filters, item details, reagents, touch/click, outside dismissal, keyboard focus/Escape and clamped viewport placement were checked without fixture injection.
- Actual live Common, Uncommon and Rare colors pass contrast checks in both themes; minimum observed ratio **7.05:1**. Other supported rarities retain the earlier fixture evidence rather than invented live examples.
- Tooltip interaction triggered **zero Blizzard or Forever AH requests**, including while switching filters/themes. No item-stats endpoint or new per-card request exists.
- Calendar remains **14 slots**, with the same six retained groups and 16 reservations. No mutation was needed to verify it.
- **82 Python**, **112 source JavaScript** and **87 generated-Worker** tests passed during release preparation, along with locked `npm ci`, formatter, both builds, public path/allowlist validation and whitespace checks.
- Independent main [JavaScript quality CI 47354506054](https://github.com/mbarisione/GuildBase/actions/runs/47354506054) succeeded on merge `99c032d`, including generated-Worker tests. This workflow remains independent of hourly collection.

### Actual item examples

**Azure Silk Vest (4324), Tailoring**, observed **14:31:12 UTC / 15:31:12 Rome**:
item level **30**, required level **25**, armor **43**, slot **Chest**, **+9 Intellect**, **+7 Frost Damage**.
The published and rendered reagent list shows **5 Bolt of Silk Cloth** and **4 Blue Dye**. Its live Uncommon text contrast is 7.48:1 light / 10.66:1 dark.

**Beer Basted Boar Ribs (2888)** is a confirmed non-equipment example: **Non-equippable**, item level 10, required level 1, status `none`, with the same observation timestamp.
This means no equipment combat attributes in this definition; it does not claim consumables have no use effects.

## Remaining limitations and follow-up

131 known items await ordinary enrichment, and 42 recipes lack resolved outputs. Missing values remain unknown; no extra immediate scans were scheduled.
Successful persistence is verified live, but the next normal run's warm reuse and regular hourly cadence remain observations for subsequent scheduled executions.
No authenticated booking write, account-preference change, guild test announcement or fresh Battle.net login was necessary for these public tooltip checks. Server authorization/session/Telegram safeguards are covered by retained regression tests and unchanged reviewed logic.

## Rollback

Previous working Worker: **`4a20916b-95b1-46b7-9c73-6f0883fb449d`**, source baseline **`86c59c7`**.
On a confirmed release problem, verify the personal production target and restore that existing Worker version:

```powershell
python scripts/wrangler_target.py --config backend/wrangler.toml show
npx.cmd --yes wrangler@4 rollback 4a20916b-95b1-46b7-9c73-6f0883fb449d --config backend/wrangler.toml
```

Preserve production enabled-channel settings, test delivery disabled, existing secrets and callbacks. Prepare a reviewed source revert of merge `99c032d` against current main and republish via the established collector/Pages procedure.
Do not restore an old D1 dump over current bookings. There is no schema rollback. Older code ignores/discards optional combat cache fields while retaining core definitions; no account, preference, reservation, history or message binding needs deletion.
The architecture remains personal Workers Free + D1 and GitHub Pages/Actions, with Prettier development-only. No paid service, new database, queue, scheduler or per-user quota was introduced. Telegram paid broadcasts remain disabled.

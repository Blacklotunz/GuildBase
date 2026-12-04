# Booking, metadata and session release - 4 December 2026

App: https://guildbase-api.personal-migration.workers.dev/app/
Pages: https://mbarisione.github.io/GuildBase/

## Provenance and deployment

Owner-reviewed PR #16 head: `bed7bc09b10b9a91ca110b9714442e8329c74789`.
Before release, remote main was exactly `2193e1a7f35c3228f8c7e77872a81bda5dd9fb98`; no unexpected changes were present.
PR #16 was marked ready and merged with a merge commit, **`773b85acd2c95e233c8a8c61cf21fa44753472f9`**, preserving its five logical commits.
Blacklotunz's original recipe commit `6c99f341d6b906d03e9b0c9654c80e2e348605c1` remains in ancestry.

Production Worker: **`4a20916b-95b1-46b7-9c73-6f0883fb449d`**, serving 100% of traffic, deployed at 13:15:31 UTC / 14:15:31 Europe/Rome.
Verified personal target: Worker `guildbase-api`, D1 `guildbase`, existing personal Free account. No resource, migration, reset, secret or billing change was performed.
Production remains `TELEGRAM_ENABLED=true`, `TELEGRAM_CHAT_TYPE=channel`. The isolated `guildbase-telegram-test` deployed version remains `TELEGRAM_ENABLED=false` in channel mode. Paid broadcasts remain disabled.

Immediately before/after Worker deployment, read-only record counts and canonical fingerprints matched for accounts, sessions, preferences, groups, reservations, proposals, commands, audit and Telegram message bindings.
There were nine accounts, 28 sessions, nine preference rows, six groups, 16 reservations, eight proposal instances, six outbox records and 33 command/audit rows.
Booking/proposal/history/message-binding fingerprints also remained unchanged after publication. Later comparisons showed changed account/session/preference fingerprints with their counts unchanged while the app was live. No account or preference mutation was issued by the release smoke scripts; booking/history/message-binding fingerprints stayed unchanged.
Only aggregate counts/digests were saved locally, never private database rows, credentials, channel IDs or database dumps. No synthetic production booking or test announcement was made.

## First actual scheduled execution

[Run 47301872468](https://github.com/mbarisione/GuildBase/actions/runs/47301872468) is confirmed as **event `schedule`**, created **2026-12-04 08:56:07 UTC / 09:56:07 Europe/Rome**, source `2193e1a`.
The run and every applicable workflow step succeeded, including state download, collection, state retention/deletion, static build and Pages publication.

- Collector: 45 seconds; scan status `ok`; 17 members.
- 95 recorded Blizzard data requests: 69 dynamic, 11 item media, six recipe definitions and nine item definitions. OAuth exchange is not included.
- HTTP 200: 83; HTTP 404: 12, all explicitly expected below-level-10 details across profile/professions/equipment/statistics for three characters.
- **HTTP 429: zero.**

This confirms scheduler activation after the hourly change. It does not establish regular hourly execution. Keep observing the existing `17 * * * *` schedule, recording actual `event=schedule` runs separately from manual validation. No replacement scheduler was introduced.
The earlier pending scheduler notes in the 3 December audit are superseded by this evidence.

## Release collection and publication

[Run 47342103428](https://github.com/mbarisione/GuildBase/actions/runs/47342103428) is a separate **manual `workflow_dispatch`** release run, source `773b85a`, created at 13:16:12 UTC / 14:16:12 Rome. It completed successfully.

- Collector: **32 seconds**, `ok`, **17 members**, **69 data requests**, **zero HTTP 429**.
- 57 HTTP 200 and the same 12 expected below-level-10 404s; no unexpected failure.
- **Zero static metadata requests**: recovered caches were reused (197 media URLs, 384 recipe definitions, 467 item definitions), all with check timestamps preceding this scan.
- Previous-state download, new state upload, old-copy deletion, static validation and Pages publication all succeeded.
- State artifact expiry is seven days; only the latest unexpired comparison-state artifact remained after cleanup. Personal observations keep the 23-plus-seven-day maximum; static definitions keep the 83-plus-seven-day maximum. Future-age deletion boundaries are regression-tested, not claimed as a 90-day live observation.
- Published snapshot generated at **13:16:39 UTC / 14:16:39 Rome**: `ok`, 17 members, **383 craftables**, 81 retained events.

## Production checks

- Worker app JavaScript matches the reviewed merged source after newline normalization. Published Pages JavaScript/CSS also match; content-versioned asset key is **`d1f9f8564dc1`**.
- Worker snapshot bytes match the newly published Pages snapshot. Updated data and source are delivered from normal production entry points.
- Public app JS, CSS, snapshot, dungeon catalog and service configuration return ETag and `public, no-cache`; matching conditional requests return **304**. HTML remains `no-store`.
- Current agenda remains `no-store`, with **14 slots, six groups and 16 reservations**. Quota policy response fields and weekly counter markup/code are absent. Creating more than six proposals is covered only by isolated tests, not synthetic production writes.
- Real signed-out production browser checks pass at 390 and 1440 pixels in light/dark themes, all eight views, Smazzi membership gate, no horizontal overflow and no JavaScript page errors.
- Local release checks: **111 JavaScript tests**, **75 Python tests**, both builds, public path/allowlist validation and whitespace pass. Earlier isolated HTTPS regression evidence covers expiry, late responses, booking capacity/idempotency and Telegram consistency; it is distinct from production authentication below.

## Authenticated production verification

The secure production verification window opened successfully at the normal `/app/#account` entry point (HTTP 200), but no completed real login was observed before its timeout. `/auth/status` confirms Battle.net is configured and remains `no-store`.

**Authenticated production session persistence, preferences and Smazzi searches remain unverified for this release.** No fixture result is substituted for that missing check, and no price or provider result is invented. The next owner-assisted read-only check is: sign in, reload, open Quando?, then search Light Fea / 17056 and 7067 in Smazzi and verify the source timestamps and saved favorites without changing them. Do not send credentials, codes or tokens to chat.

## Rollback

The previous working Worker version is **`6403ac88-d8a3-4c17-b198-5a3354b6c2df`**. Roll back only on a confirmed release problem:

```powershell
python scripts/wrangler_target.py --config backend/wrangler.toml show
npx.cmd --yes wrangler@4 rollback 6403ac88-d8a3-4c17-b198-5a3354b6c2df --config backend/wrangler.toml
```

First verify the selected Worker and D1 remain the personal production target. Preserve enabled channel delivery and existing secrets; confirm deployed flags after rollback. Never restore an old D1 dump over current bookings.
For frontend/collector rollback, prepare a source revert of PR #16 against current main, run the usual checks, then use the existing collector/Pages workflow. Revert deployment/source, not accounts, sessions, preferences, booking or outbox data; no schema rollback is needed.
Old code restores the former weekly proposal restriction using retained audit history, so members with more than six creations may temporarily be blocked from creating further proposals under that old policy. Existing reservations remain intact.
No paid infrastructure, external queue, additional database, quota service or authenticated offline cache was introduced.

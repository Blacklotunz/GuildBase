# Isolated two-phone Telegram acceptance

## Completed basic live acceptance — 2 December 2026

Both test-only credential sets were uploaded through hidden local prompts. Actual Battle.net login and session reload
were verified on the test origin, including three verified owned guild characters for the first tester. Two independent
test accounts subsequently participated. The owner authorized enabling only test announcements and queuing the existing
3 December 23:00 Europe/Rome proposal; the other proposal stayed disabled and unsent.

The owner reported successful announcement receipt, exact-event deep link without automatic booking, booking/withdrawal
updates, dungeon change and reconfirmation, and cancellation/cancelled-link handling. Read-only D1 verification confirmed
the selected cancelled proposal at notification version/delivered version 9/9, `synced`, one message binding and no error.
UI/phone behavior is owner-reported; the agent independently verified app routing, login persistence and database state.

After the owner confirmed completion, **test Telegram announcements were disabled again**. The app/test database are
retained for audit; production configuration/resources remain unchanged. No further test reservation or data cleanup was
performed. Provider-failure/permission-removal scenarios remain covered by isolated fixtures, not this basic live run.

## Approved isolated deployment — 2 December 2026

The owner approved creating/deploying only the personal **guildbase-telegram-test** Worker and separate D1 database.
All six migrations were applied to that new test database; verification found zero accounts, proposals, bookings and
notifications. The test Worker was deployed with `TELEGRAM_ENABLED=false` and channel mode. Its app is:

**https://guildbase-telegram-test.personal-migration.workers.dev/app/**

Live smoke verification found the app serving its own API origin, all 17 read-only roster members, no groups, no JavaScript
errors and no requests to the production API. Test-only credential upload and interactive Battle.net acceptance are separate
steps; use the hidden-prompt helpers with the explicit test selector below. Announcements remain disabled until a later
explicitly approved two-phone test. No production config/resource or real booking was changed by this deployment.

The actual allocated database UUID is stored only in the ignored local test config; the tracked example retains its
unallocated placeholder. The following sections preserve the initial preparation and explain the selection guards.

## Initial local preparation

Production `backend/wrangler.toml`, Worker `guildbase-api`, and D1 `guildbase` are untouched. The earlier
`state/acceptance/wrangler.json` is absent, and the personal D1 inventory contains only the production database.
No reusable isolated booking database was found during initial preparation. The approved test resources above were
subsequently created separately; no existing production database was copied.

## Prepared target

The ignored `backend/wrangler.telegram-test.json` selects:

- Proposed personal Worker **guildbase-telegram-test**.
- Proposed separate D1 database **guildbase-telegram-test**, binding **DB**.
- Proposed app **https://guildbase-telegram-test.personal-migration.workers.dev/app/**.
- `GUILDBASE_ENV=test`, `TELEGRAM_CHAT_TYPE=channel`, `TELEGRAM_ENABLED=false`.
- An unallocated zero database UUID, so secret uploads, remote migrations and deployment fail closed until provisioned.

The matching tracked `.example.json` has no credentials; the local copy includes the personal account selection and is
ignored. Never add the bot token or numeric destination ID to either file. They belong only in Worker secrets after approval.
Public Blizzard roster/catalog JSON may be read from Pages, but all account identities, ownership proofs, preferences,
proposals, bookings, completion changes, auction favorites and notification state use the separate test DB. No production
D1 dump or participant/session copy is used. Local schema preparation created an empty database with zero proposals,
bookings and notifications under ignored `artifacts/telegram-test/d1`.

## Exact next command — safe before remote approval

In your own interactive PowerShell window:

```powershell
python "C:\Users\MatteoB\Projects\GuildBase\scripts\telegram_admin.py" --config "C:\Users\MatteoB\Projects\GuildBase\backend\wrangler.telegram-test.json" configure --validate-only
```

Enter the bot token and channel ID at the **hidden** prompts; enter `channel` at the type prompt. This makes only the
read-only Telegram identity/destination/administrator/posting checks. It does not upload secrets, enable Telegram, deploy,
migrate remotely, create resources or send a message. Expected success includes:

```text
Selected Worker: guildbase-telegram-test; D1: guildbase-telegram-test
Telegram permissions validated. No credentials uploaded, no resources created, no message sent. Selected Telegram mode remains false.
```

No bot token or channel ID is printed. Do not pipe input through a command line or redirect an interactive secret prompt.
Removing `--validate-only` currently stops before prompting because the remote test database has not been allocated.

## One selector for every operation

The helpers reject missing/invalid explicitly selected files instead of falling back. Non-default profiles must declare
test mode and have different Worker/database names and IDs from production, the same personal account selection, and a
matching test `APP_URL`. Existing simple production TOML and test JSON profiles need no new dependency. Named Wrangler
environments are not used; each target has its own complete configuration.

```powershell
Set-Location C:\Users\MatteoB\Projects\GuildBase
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json show
# Local migrations only; separate persisted local booking data:
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json migrate
```

After **separate owner approval and provisioning**, these commands all use that same config and its `DB` binding:

```powershell
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json migrate --remote
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json deploy
python scripts/configure_battlenet.py --config backend/wrangler.telegram-test.json
python scripts/telegram_admin.py --config backend/wrangler.telegram-test.json configure
python scripts/telegram_admin.py --config backend/wrangler.telegram-test.json status
```

Do not run the remote commands before approval. Plain `telegram_admin.py` or `configure_battlenet.py` still defaults to the
legacy production config for backward compatibility: **always include the test selector for this acceptance run**.
After allocation, the test Worker must exist before secret upload: the helper checks it with `secret list` and refuses
failure rather than implicitly creating a Worker. Direct migration/deployment commands must also always include the same
`--config` and `DB` binding; the wrappers make that selection explicit and refuse unallocated remote targets.

## Phone login and links

The Worker serves `/app/service.json` with its **own origin**, rather than inheriting the production API URL in shared
static assets. Test announcements require explicit `APP_URL` and cannot fall back to the production app. A URL button
opens `.../app/#calendar?proposal=ID`; opening does not book. Existing single-use OAuth state restores that same proposal
on the test origin. This path is verified with isolated HTTPS/browser OAuth and Telegram fixtures; real two-phone login
cannot be claimed before the remote test app exists and credentials are configured.

For a separate test Blizzard OAuth client, register exactly:

```text
https://guildbase-telegram-test.personal-migration.workers.dev/auth/battlenet/callback
```

Keep the production client/callback unchanged. Upload the test client through the selected-target Battle.net helper's
hidden prompts after approval. It creates a separate server token-encryption key for the test Worker as needed. Sessions
are host-only and test accounts/preferences are stored separately. No production Blizzard or Telegram credentials are copied.

## Proposed remote resources and approval boundary

Two physical phones need a reachable HTTPS app; localhost alone is not sufficient. Proposed resources in the existing
personal account are **one Worker `guildbase-telegram-test`** and **one D1 database `guildbase-telegram-test`**. No additional
Pages site, paid queue, tunnel service or other infrastructure is proposed. Expected incremental cost is **$0 within the
account's shared Workers Free/D1 allowances**. The account currently has one D1 database; the owner must still confirm
Workers Free billing and remaining shared quotas before approval. See
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/). Paid broadcasting remains explicitly disabled.

Owner approval is needed before creating that remote D1, inserting its returned UUID into only the ignored test config,
applying its migrations, deploying the test Worker, and uploading its test-only secrets. Registering the separate Blizzard
test client/callback is also an owner step. Keep Telegram disabled during those operations. A later explicit approval is
needed to enable announcements for the private test channel, send live test messages and write isolated test bookings.
None of those remote changes or live writes are part of the current preparation. Production resources/config remain untouched.

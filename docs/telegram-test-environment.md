# Isolated two-phone Telegram acceptance

## Current state after 2 December 2026

The personal **guildbase-telegram-test** Worker and separate **guildbase-telegram-test** D1 database already exist.
All six migrations have been applied, test-only credentials have been uploaded, and basic live acceptance is complete.
See the [live acceptance record](#live-acceptance-record) for evidence and its limits.
**Test announcements are disabled (`TELEGRAM_ENABLED=false`)**; the app and isolated records remain available for audit.
Do not recreate the database, reapply initial provisioning or replace existing credentials merely to review this setup.
Production `backend/wrangler.toml`, Worker `guildbase-api` and D1 `guildbase` remain untouched.

Test app: **https://guildbase-telegram-test.personal-migration.workers.dev/app/**

The ignored `backend/wrangler.telegram-test.json` contains the allocated test database UUID and selects:

- Worker and D1 **guildbase-telegram-test**, binding **DB**.
- `GUILDBASE_ENV=test`, `TELEGRAM_CHAT_TYPE=channel`, `TELEGRAM_ENABLED=false`.
- `APP_URL=https://guildbase-telegram-test.personal-migration.workers.dev/app/`.

The tracked `.example.json` deliberately retains an unallocated zero UUID; it describes first-time preparation, not
current remote state. Bot token and numeric destination ID belong exclusively in Worker secrets, never either config.
Public roster/catalog JSON may be read from Pages. Accounts, ownership proofs, preferences, proposals, bookings,
completion changes, favorites and notification state use the separate test D1. No production dump or session copy is used.

## Live acceptance record

2 December 2026:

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

## Current read-only permission revalidation

Optional, from your own interactive PowerShell window; no provisioning is needed for the existing environment:

```powershell
Set-Location C:\Users\MatteoB\Projects\GuildBase
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json show
python scripts/telegram_admin.py --config backend/wrangler.telegram-test.json configure --validate-only
```

Enter the bot token and channel ID at hidden prompts and `channel` at the type prompt. This performs only Telegram
identity/destination/administrator/posting checks. It does not invoke Wrangler, upload secrets, enable announcements,
deploy, migrate, create resources or send a message. Expected success includes:

```text
Selected Worker: guildbase-telegram-test; D1: guildbase-telegram-test
Telegram permissions validated. No credentials uploaded, no resources created, no message sent. Selected Telegram mode remains false.
```

Never put secret input in command arguments or redirect it to files.

## First-time setup on a fresh checkout only

These are bootstrap instructions, not outstanding work for the existing test environment.
Restore the ignored test config securely if available. Otherwise prepare it from
`backend/wrangler.telegram-test.example.json`, selecting the personal account and distinct test Worker/database names.
Do not overwrite an existing allocated test config. A zero UUID permits local preparation, but no remote operation.
Resource creation requires owner approval; after approved creation, store only the returned test UUID in the ignored
config. Never reuse the production UUID with a different database name.

Remote test operations require a valid trusted production reference in the default `backend/wrangler.toml`, including
its account and actual nonzero D1 UUID. If that reference is missing or invalid, helpers refuse before invoking Wrangler.
Restore it from the owner's trusted local configuration; do not guess an identity or bypass the guard. The selected
config is re-read and canonical database UUIDs compared before remote execution. Missing/malformed explicit test paths
never fall back to production. Local preparation and read-only Telegram `--validate-only` remain available without the
production reference. Each target uses a complete standalone config; named Wrangler environments are not used.

Local migrations use separate ignored storage and do not provision remote resources:

```powershell
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json migrate
```

## Future approved remote changes

The following are reference commands for separately authorized changes, not steps still required after acceptance:

```powershell
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json migrate --remote
python scripts/wrangler_target.py --config backend/wrangler.telegram-test.json deploy
python scripts/configure_battlenet.py --config backend/wrangler.telegram-test.json
python scripts/telegram_admin.py --config backend/wrangler.telegram-test.json configure
```

All use the same explicit config and DB binding. The credential helpers require the selected Worker to exist before
uploading secrets. Plain `telegram_admin.py` or `configure_battlenet.py` still defaults to production for compatibility:
**always include the test selector**. Do not use direct Wrangler commands to bypass target validation.
Keep announcements disabled during setup. Enabling delivery, sending live test messages or changing test bookings
requires explicit approval. Production resources are outside this isolated procedure.

## Phone login and proposal links

The app serves `/app/service.json` with its own API origin. Test announcements require explicit test `APP_URL` and cannot
fall back to production. Buttons open `/app/#calendar?proposal=ID` without booking. Single-use OAuth state restores that
same proposal on the test origin. Actual login persistence was verified, and the owner confirmed the two-phone journey;
see the acceptance record above. Register this exact callback on the separate test Blizzard client:

```text
https://guildbase-telegram-test.personal-migration.workers.dev/auth/battlenet/callback
```

That test client and its credentials are already configured. Keep the production client/callback unchanged. Any future
credential replacement uses hidden prompts with the test selector. Sessions are host-only; no production credentials
are copied. The helper supplies a separate server token-encryption key as needed.

## Resources, cost and approval boundary

The approved setup uses one personal Worker and one distinct D1 database, both **guildbase-telegram-test**. No additional
Pages site, paid queue, tunnel service or other infrastructure is required. Usage shares the account's Workers Free/D1
allowances; the owner must continue to verify Free billing and remaining quotas. See
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/). Paid broadcasting remains disabled.
The existing resources are retained for audit, not awaiting provisioning. Further remote changes require their own
authorization; test acceptance does not authorize enabling production Telegram or changing production reservations.

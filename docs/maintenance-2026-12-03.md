# Maintenance - 3 December 2026

The booking incident was investigated separately using scoped read-only production queries. No reservation repair,
recreation or cancellation is part of this maintenance release. Raw incident evidence remains in ignored local artifacts,
not this public repository.

## Skyborne portrait

Published Arygor Dyloh fields were class 11 (Druid), race 95 (High Order Skyborne), gender FEMALE.
The deployed `/app/assets/game/class-11.jpg` returned HTTP 200 and decoded at 56 pixels; the working Dwarf control
`race-3-male.jpg` also returned 200. No new Druid icon is needed. The missing image was the Skyborne portrait:
`race-95-female.jpg` returned 404, and the renderer's race allowlist stopped at IDs 1-8, so it did not even request that image.

The fix adds only explicit race-95 support and vendors the original named Skyborne male/female JPEGs, unchanged,
from the same trusted game-icon CDN already used for other portraits. Both returned HTTP 200 and were visually inspected.
Their source URLs and SHA-256 hashes are in `game-assets.json`. Runtime requests use local static assets; no per-card
Blizzard or CDN calls are introduced. Unknown races/genders and image load errors retain the accessible fallback.

Before deployment, the real public dashboard at 390 px reproduced a missing portrait and working Druid icon in Casa
and Il mio piggì. Arygor was not currently displayed in I ragazzi under the existing account/player visibility rules;
those rules are preserved, not bypassed to manufacture a live card. The isolated authenticated fixture verifies the
same Skyborne/Druid character in Casa, personal and guild cards, and dispatches an image error to verify fallback retention.
Production phone results are recorded below.

Checks: 68 Python tests, 111 JavaScript tests, Worker/static builds, public bundle/path/hash validation, whitespace checks,
and complete isolated HTTPS account/browser acceptance including the new three-view image and fallback regression.

## Hourly collector

Reviewed draft PR #14 contained exactly one changed workflow line: `17 */3 * * *` to **`17 * * * *`**.
Merged independently as `204cead27ce24776a96be167ed131be9aa0a16e1`, preserving its original commit `5d1fbcf`.
The serialized concurrency group, cancel-in-progress=false, workflow_dispatch, main-only guard, comparison-state recovery,
retention/deletion, partial-scan handling and protected Pages publication are unchanged. Worker cleanup/Telegram cron is not altered.
Deployment/state-maintenance focused tests passed before merge.

Baseline before this change: manual run `47133165623`, scan `2026-12-03T15:00:12Z`, status ok, 17 members,
**89 recorded data requests**, collector step **61 seconds**, **0 HTTP 429s**. Counts exclude the successful OAuth token
exchange. Recorded data statuses were 76 x 200, 12 x 404 in character datasets and 1 x 502 in optional static-item lookup.
The later validation explicitly classifies the twelve character 404s as below-level-10 unavailability. These are measurements of that baseline, not a forecast of every future run or evidence of the new schedule.

The hourly configuration is validated with an explicitly manual workflow run. Publication, request totals, collector-step
duration and 429 diagnostics are recorded from the run's retained state and Actions metadata. The first observed run with
event=schedule after this rollout is reported separately. An older scheduled run or workflow_dispatch never counts as that proof.


## Deployment and manual validation outcomes

Portrait fix merged through [PR #15](https://github.com/mbarisione/GuildBase/pull/15) as
**`51c0317badd51b56cb0ef37544ca751eab009a3b`**. Production Worker version:
**`6403ac88-d8a3-4c17-b198-5a3354b6c2df`**. No migration or reservation repair was performed.
Production Telegram remains enabled; isolated delivery remains disabled.

Actual post-release public phone check (390 px) selected the real Arygor profile in a disposable browser-local context:
Casa and Il mio piggì both requested local `race-95-female.jpg` and `class-11.jpg`, returned 200, and decoded at 56 px.
The Worker portrait endpoint returns the exact 2445-byte vendored asset. I ragazzi currently excludes Arygor through
`hidden_character_ids` (saved displayed-character preference), not an icon error. No account preference/visibility rule
was changed; that shared guild card is covered by the isolated authenticated test. The complete isolated browser suite
also verified an image-error fallback without removing the working Druid icon.

Collector/publication observations (all **manual workflow_dispatch**, not scheduled):

| Run | Source commit | Recorded data requests | Collector step | HTTP 429 | Scan / publication |
| --- | --- | ---: | ---: | ---: | --- |
| [47140032432](https://github.com/mbarisione/GuildBase/actions/runs/47140032432) | 204cead | 212 | 136 s | 0 | ok / success |
| [47140818618](https://github.com/mbarisione/GuildBase/actions/runs/47140818618) | 51c0317 | 247 | 121 s | 0 | ok / Pages deployment_failed |
| [47141826647](https://github.com/mbarisione/GuildBase/actions/runs/47141826647) | 51c0317 | 69 | 30 s | 0 | ok / success |

Each scan received 17 roster members. These counts exclude the successful OAuth token exchange. All three have twelve
explicit `unavailable_below_level_10` 404 observations (three characters across profile/professions/equipment/statistics),
not rate limiting. The first two runs also made 143 and 178 optional static item lookups; the warm run needed none.
Thus observed request/duration variation includes cache warm-up, not a change to the four character datasets collected.
The failed run's collector, state save, build and artifact upload all succeeded; only Pages deployment failed. One bounded
fresh-workflow retry succeeded, preserving current-run artifact selection and comparison state recovery.
Temporary full collector-state downloads were removed after producing aggregate metrics; no extra unretained comparison
state or private incident data is committed. Existing GitHub artifact expiration/deletion and collection retention remain unchanged.

## Scheduled observation still pending

No run with `event=schedule` created after the 15:23 UTC hourly-schedule merge was visible at the final check. The next
nominal cron point is 16:17 UTC / 17:17 Europe/Rome. The earlier scheduled run under the previous configuration and all
manual validations above are explicitly not counted as evidence of the first new hourly scheduled run. Observe that
first real scheduled run separately, including publication status, retained request counts, collector-step duration and 429s.


## Update - 4 December 2026: scheduled activation confirmed

The first successful post-change run is [47301872468](https://github.com/mbarisione/GuildBase/actions/runs/47301872468), **event `schedule`**, created at 08:56:07 UTC / 09:56:07 Rome, source `2193e1a`.
Collection took 45 seconds: 17 members, 95 recorded data requests (69 dynamic / 26 static), zero HTTP 429; the 12 expected below-level-10 404s remain explicitly classified. State recovery, retention/deletion, build and Pages publication succeeded.
This supersedes the pending observation above. It proves activation, not regular hourly execution. Manual runs remain separate evidence.
See [the production release record](pr16-production-release.md) for the later PR #16 release run, deployed version and checks.

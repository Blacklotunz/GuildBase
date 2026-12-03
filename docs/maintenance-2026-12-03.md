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
and Il mio piggi. Arygor was not currently displayed in I ragazzi under the existing account/player visibility rules;
those rules are preserved, not bypassed to manufacture a live card. The isolated authenticated fixture verifies the
same Skyborne/Druid character in Casa, personal and guild cards, and dispatches an image error to verify fallback retention.
Production phone results are recorded after deployment.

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
exchange. Recorded data statuses were 76 x 200, 12 x 404 and 1 x 502; optional static-item failures do not imply profile
failure. These are measurements of that baseline, not a forecast of every future run or evidence of the new schedule.

The hourly configuration is validated with an explicitly manual workflow run. Publication, request totals, collector-step
duration and 429 diagnostics are recorded from the run's retained state and Actions metadata. The first observed run with
event=schedule after this rollout is reported separately. An older scheduled run or workflow_dispatch never counts as that proof.

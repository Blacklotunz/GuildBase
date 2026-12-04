# Blacklotunz contributions: integration review

Baseline: `86c59c74aedac0c831453c8097b9e47e0c1cf08d`, production application merge `773b85a`, Worker `4a20916b-95b1-46b7-9c73-6f0883fb449d`.
Historical pre-release branch: `integration/blacklotunz-tooltips-formatting`. The owner subsequently approved release through PR #18; see the [production release record](pr18-production-release.md). No migration, reset, synthetic production reservation or test announcement was performed.
During the draft review, production Worker version was checked read-only and remained unchanged.

## Contribution history and conflict resolution

- PR #12 reviewed head: **`08458a0cc77ad32155942beb901ea666ffdd994b`**. Its original history includes `34d6dcf` (initial tooltips), `2c4a49e` (upstream merge), `bb44c3f` (filter/tooltip improvements) and `08458a0` (combat metadata). All original commits and author identities remain ancestors.
- Functional integration merge: **`64a52e1`**. Collector conflicts retain PR16 refresh/retention/failure behavior and add the contributor's validated combat parser and projection. The browser export conflict retains both public-request coalescing and tooltip helpers. The unrelated Worker CORS refactor is excluded; origin policy is unchanged.
- Build compatibility commit: **`566829c`**, before formatting. Static import removal now recognizes whitespace, multiline imports and both quote styles, checks expected dependencies, and rejects unexpected module shapes. Public-path validation accepts formatter whitespace.
- PR #17 original head: **`0cd03bd3fc324834c3276c4a1dce7f9275a0914f`**. Original authorship and history remain intact through formatter merge **`377a1b1`**.
- Formatting conflicts take the current integrated application source, not PR17's older source. In particular, the modify/delete conflict keeps `backend/proposals.mjs` deleted. PR16's quota removal, session generation fencing, public cache policy and all Telegram safeguards remain.
- Final enrichment validation/measurement commit: **`7987272`**. Nested required levels and stable stat identifiers are supported; provider failures retain valid values and explicitly report unavailable refreshes. Fixture freshness is supplied so retained-recipe cache tests cannot pass merely because personal recipes were pruned.

The formatter merge contains no application logic changes: normalized semantic AST comparison passed for all **12** web/backend JavaScript modules, excluding parser source positions/comments and equivalent quoted property names. Build compatibility changes were committed before that comparison; later validation work is separate Python/test code.

## Tooltips and filters

Profession selection composes with the case-insensitive partial item-name filter, using already published craftable definitions and existing visible-crafter rules.
Tooltips retain English item/recipe/stat/slot names, Italian labels, required reagents and existing crafter information. Stable item/recipe and available stat identifiers are preserved.
Item level, required level (including nested requirements), armor, inventory slot and numeric combat attributes appear only when supplied and validated. Explicit zero is distinct from missing.

Desktop supports pointer hover and focus; clicking/tapping pins details, tapping again or outside dismisses, and Escape closes without discarding keyboard focus. Opening a different item closes the previous tooltip. Navigation/resize/outside scrolling dismisses it.
Placement is fixed and clamped within viewport margins; long details are scrollable. No hover-only mobile interaction is required.
Each supported item rarity has a theme-specific hue; computed normal-text contrast is tested at **at least 4.5:1** against the card/tooltip surface in both themes. English content names are not translated.
Tooltip opening, filtering and navigation make **zero additional Blizzard or Forever AH requests**; browser assertions also reject the obsolete item-stats route. There is no new Worker tooltip endpoint or per-card fetch.

## Existing metadata cache extension

The existing `craftable_item_details` ID cache is extended, not duplicated. It remains scoped to `static-forever-eu` / `en_US`.
Allowlisted fields now include item/required level, armor, inventory slot, sanitized nested stat name/value/stable IDs, and enrichment status/attempt/observation timestamps.
Unknown nested properties and personal fields are discarded. Item IDs and the dynamic association of learned recipes/crafters are not conflated with static definitions.

- Successful definitions retain the **30-day refresh** interval.
- Legacy cached crafted outputs receive a **bounded one-time enrichment**; cached reagents and already enriched items are not invalidated/refetched just for this feature.
- Existing max **256 optional recipe/item requests**, **90-second phase budget**, five-second per-request timeout and source-failure stopping remain. Recipe acquisition shares that budget; real latency may spread enrichment over more scans than the zero-latency measurement below.
- Valid category/inventory evidence distinguishes a non-equipment item with no combat attributes (`none`) from missing data (`unavailable`). A successful `none` is cached and does not cause hourly enrichment retries.
- Missing/malformed fields or provider failures back off for the existing default **one day**. They preserve last valid definitions and original observation timestamps; `checked_at` and combat check timestamps record attempts separately. Incomplete stat lists cannot erase previously valid stats.
- Static retention remains **90 days maximum**, cloud state 83 days plus seven-day artifact expiry. Personal observations keep the existing **23 plus seven-day maximum of 30 days**. No character data is retained under the longer-lived definition classification.

Projection retains enrichment status and timestamps. Unknown statistics are presented as unavailable; retained valid attributes remain visible with an honest failed-refresh message. No point-in-time in-game event is invented.

## Enrichment request measurements

`python tests/benchmark_tooltip_enrichment.py --published` read only the public snapshot generated **2026-12-04T13:16:39Z**. It extracted **341 known crafted item IDs** from **341 recipes with resolved outputs**; other published recipes without resolved output IDs are not invented.
All simulated item responses are explicitly fixtures, not a live Blizzard acquisition. With legacy valid caches and a 256-request phase cap, successive passes made **256, 85, then 0** static requests. Each known crafted item was acquired once, flags survived serialization/pruning, and the final warm pass reused the definitions. **Blizzard network requests: zero.**
The small deterministic regression uses nine legacy definitions with a three-request cap: **3, 3, 3, 0**.
These are incremental item enrichment counts with already resolved recipe/core caches. Normal unknown recipes/reagents, failures and the time budget can consume shared capacity and require more actual hourly scans. No fixed live completion time is promised.

## Formatting, dependencies and independent CI

PR17's Prettier settings, private package manifest, lockfile and `npm run format` / `npm run lint` commands are retained. The lockfile resolves **Prettier 3.10.2**, exclusively a development dependency.
Use `npm ci`; no dependency is added to Worker/frontend runtime. Generated bundles, node_modules, state, Wrangler data and ignored artifacts are excluded.

The proposed lint step is deliberately **not added to `update.yml`**. Existing hourly collection remains `17 * * * *`, with the original test/recovery/publication behavior unchanged.
A separate `.github/workflows/javascript-quality.yml` runs locked installation, formatting, bundle generation and generated-Worker tests on relevant PR/main changes or manual dispatch. It uses read-only repository permissions and no production environment or secrets. A formatting-only failure therefore cannot block guild data refreshes.
No new bundler, framework, database, hosting service or queue is introduced. Existing public repository CI and personal free infrastructure remain sufficient.

## Verification

Passed locally:

- **82 Python tests**, including previous metadata retention/backoff regressions plus one-time enrichment, successful absence versus unknown, partial/malformed/failure preservation, nested allowlists, stable IDs, required levels and exact request budgets.
- **112 source JavaScript tests**, including more than six proposals, ownership/capacity/idempotency, cache validation and every retained Telegram F01-F07 regression.
- **87 tests with the generated standalone Worker entry point**: booking, account/OAuth, auction, public cache paths and Telegram integration/cleanup. Tests also retain direct hardened Telegram module checks. The generated module is imported/executed, not merely syntax checked.
- Public browser journey at **320, 390 and 1440 pixels**, both themes: combined filters, crafter/reagent retention, tooltips, all nine rarity contrasts, viewport placement, focus/Escape/outside/touch dismissal, deep links/reload and no provider requests from interaction.
- Existing isolated HTTPS two-account/channel journey, including delayed session responses/expiry, ambiguous mutation recovery, account isolation, auction failure recovery and booking/grace behavior. All writes/announcements use fixture D1/providers only.
- Cache-enabled browser checks still show conditional revalidation, updated source/snapshot delivery and no data re-fetch for local details/recipe filtering.
- Both builds, generated Worker validation, public path/allowlist validation, `npm ci`, formatter check and whitespace checks.

Production was not deployed or interactively tested. Real Forever combat payload availability and the duration of the first live enrichment remain to be observed after approval. Missing optional combat fields remain unknown; fixture coverage is not substituted for that live verification. The existing production authentication/AH status is not changed by this draft.

## Reproduction and review-only rollout

```powershell
npm.cmd ci
npm.cmd run lint
python -m unittest discover -s tests -q
node --test tests/dashboard.test.cjs tests/shared.test.mjs tests/accounts.test.mjs tests/auction.test.mjs tests/public-cache.test.mjs tests/pages.test.cjs tests/telegram.test.mjs
node backend/build.mjs
$env:GUILDBASE_WORKER_MODULE = '../backend/dist/server/index.js'
node --test tests/shared.test.mjs tests/accounts.test.mjs tests/auction.test.mjs tests/public-cache.test.mjs tests/telegram.test.mjs
Remove-Item Env:GUILDBASE_WORKER_MODULE
python scripts/build.py
python scripts/validate_site.py
python tests/benchmark_tooltip_enrichment.py --published
```

Run the existing browser commands with the existing ignored Playwright installation in `NODE_PATH`: `tests/browser.cjs`, `tests/accounts-browser.cjs` with `QA_TELEGRAM_TYPE=channel`, and `tests/cache-browser.cjs`.
Before deployment, independently review the draft, original contributor commits, generated bundle and CI. Recheck latest main and production target. No migration, data transfer, reservation reset, secret or billing change is required.
After explicit release approval, merge preserving contributor ancestry, deploy the reviewed personal Worker and publish through the existing collector/Pages procedure. Preserve production enabled-channel Telegram, disabled test delivery and callback URLs. Observe bounded initial enrichment and a warm scan, along with zero 429 loops and actual provider fields.
Rollback application/source to the currently deployed PR16 baseline using the existing release procedure; never restore an old D1 dump over newer bookings. New optional cache fields are backward-compatible and may be discarded by the previous collector's allowlists. No schema rollback or favorite/preference/bookings deletion is needed.

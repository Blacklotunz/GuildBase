# MAGAZ first release audit - 2026-12-01

Follow-up: [v1.1 release, Telegram setup and fresh Moon Nez evidence](v1.1-release.md).

## Production behavior

Eight routes and current Italian tab names are unchanged. Mobile navigation is an app-styled disclosure inside
the sticky header, with an active-view label, theme control and an ellipsized account name (full accessible name/title).
It opens from every view after scrolling, dismisses on destination, second trigger tap, outside pointer or Escape,
and returns keyboard focus appropriately. Menu height follows the visual viewport and header/safe-area geometry.
No global outline, text-selection or caret reset is used.

## Confirmed interaction causes

Before this release, production touch emulation showed `aria-expanded=false` after a second character-icon tap,
but the name's computed visibility remained `visible`: CSS `:hover`/`:focus-visible` kept it open. Explicit shared
popover state now controls visibility; touch-generated focus/hover cannot reopen a dismissed name. Another icon
transfers the name, outside dismissal and Escape clear it, while fine-pointer hover and keyboard focus still work.

Production also unconditionally focused `main#content` on initial load/navigation. It matched `:focus-visible` and
used the browser's native `auto 1px` outline. Pointer navigation now avoids/clears that specific focus, and intentional
keyboard focus has an explicit green outline. Real inputs keep their caret; normal text selection is unchanged.
The permanently focusable main ancestor also acquired focus from ordinary pointer clicks; it is now focusable only for explicit keyboard navigation and the skip link. No contenteditable elements were present. The reported blinking desktop text caret was not reproduced in a default
Edge profile; browser caret-browsing settings are not disabled by MAGAZ. Physical-device/browser-setting checks are
reported separately from viewport/touch emulation. [Microsoft documents the F7 caret-browsing toggle](https://support.microsoft.com/en-us/accessibility/edge/accessibility-features-in-microsoft-edge); its state in the reporting browser is unverified.

## Equipment icons

Existing Forever AH `/v1/items/{id}/icon` returned JPEG 200 for Long Silken Cloak (4326), but 404 for
Cape of the Brotherhood (5193), Golemguard Chest (271098), Raptorclaw Greaves (273025), Red Wool Cloak (273825)
and invalid ID 2147483647. Missing provider icons must remain fallbacks, not a different item's image.

The credential-safe [item-media probe](https://github.com/mbarisione/GuildBase/actions/runs/46561087670)
queried Blizzard `/data/wow/media/item/{id}` with `static-forever-eu`, `en_US`. All seven sampled IDs returned matching
item IDs and Forever CDN icon references. Actual CDN requests returned JPEG 200 for 4326, 5193, 271098, 273025,
273805 (Blackrock Harness), 273825 and 7048 (Azure Silk Hood). The new chest/boot images were visually inspected.
This verifies those samples; it does not promise every equipped ID has an available icon.

The collector shares a cache keyed by stable item ID, refreshing successes after seven days and failed lookups after
one day. Each run has a maximum request count and a 90-second optional-work budget, with five-second media timeouts.
It deduplicates all equipped IDs across members, never queries metadata from the UI, validates the returned item ID
and strict Forever CDN URL, and publishes only needed URL/observation pairs. Failures preserve the last valid URL
and its original timestamp; cache entries expire under the existing state TTL. Missing/failed images keep slot fallbacks.

## Verified final encounters

The guild rule is a positive kill count for a verified final encounter of the specific instance. Source encounter order
comes from the linked Forever-client pages (build 1.60.1.70888), not Retail or generic Classic assumptions. Actual
statistic ID/name pairs were checked in [Blizzard probe 46470050574](https://github.com/mbarisione/GuildBase/actions/runs/46470050574).
Only exact instance, statistic ID and English statistic-name matches qualify. No undocumented alternative ending is used.

Coverage is **10/35**, with the following mappings:

| Instance | Observed statistic ID | Final encounter source |
| --- | --- | --- |
| Hall of Thanes | 63573 | [Forever encounter order](https://forevermastery.com/en/dungeons/hall-of-thanes) |
| Ruins of Lordaeron | 63571 | [Forever encounter order](https://forevermastery.com/en/dungeons/ruins-of-lordaeron) |
| Ragefire Chasm | 15027 | [Forever encounter order](https://forevermastery.com/en/dungeons/ragefire-chasm) |
| Wailing Caverns | 15028 | [Forever encounter order](https://forevermastery.com/en/dungeons/wailing-caverns) |
| The Deadmines | 63570 | [Forever encounter order](https://forevermastery.com/en/dungeons/deadmines) |
| Shadowfang Keep | 1092 | [Forever encounter order](https://forevermastery.com/en/dungeons/shadowfang-keep) |
| Stormwind Stockade | 15029 | [Forever encounter order](https://forevermastery.com/en/dungeons/stormwind-stockade) |
| Blackfathom Deeps | 6137 | [Forever encounter order](https://forevermastery.com/en/dungeons/blackfathom-deeps) |
| Gnomeregan | 6140 | [Forever encounter order](https://forevermastery.com/en/dungeons/gnomeregan) |
| Razorfen Kraul | 6139 | [Forever encounter order](https://forevermastery.com/en/dungeons/razorfen-kraul) |

Ragefire Chasm uses the specific Bazzalan statistic 15027, not the account-wide criterion shared with Hall of Thanes.
Existing retained positive observations are evaluated immediately; no new kill or invented run timestamp is needed.
The ordinary collector keeps explicit zeros distinct from missing entries. Partial failures preserve prior valid observations.
Unmapped instances and absent statistics remain unknown. Unknown is not presented as a verified absence of a run.

Manual confirmations retain provenance `Confermato manualmente`; inferred records show `Boss finale sconfitto` and
only the observation time. Negative corrections live in the additive `completion_overrides` table, take precedence over
same or newer evidence, and persist until explicit automatic detection or a new manual confirmation is chosen.
They are user preferences, not re-dated Blizzard data. Deleting a character association cascades these preferences.
Existing positive confirmations, accounts and reservations are preserved.

The remaining **25/35** lack a verified observed statistic mapping and stay manual/unknown:

Excavation Site: Wetlands, City of Dalaran, The Drowned City, Krol'dok Stronghold, Alcaz Prison, Blackmaw Hold, Shaper's Terrace, Scarlet Monastery: Graveyard, Scarlet Monastery: Library, Scarlet Monastery: Armory, Scarlet Monastery: Cathedral, Razorfen Downs, Uldaman, Zul'Farrak, Maraudon, The Temple of Atal'Hakkar, Blackrock Depths, Lower Blackrock Spire, Upper Blackrock Spire, Scholomance, Stratholme: Live, Stratholme: Dead, Dire Maul: East, Dire Maul: North, Dire Maul: West.

## Weekly proposals and auction copy

Six proposals per stable authenticated account, Monday 00:00 Europe/Rome inclusive to next Monday exclusive.
SQL enforcement and response usage share `weekBounds`; release-week existing audit records are included.
Cancelled proposals count; joining does not. Atomic sixth/seventh competition and idempotent retries are tested.
DST weeks correctly span 167 or 169 hours. The seven-date departure window and all existing reservations are independent.
`Proposte questa settimana` shows actual used/limit and the next Monday reset.

Smazzi still uses integer copper and the pinned EU PvP Alliance market. Gold/silver/copper are English in results,
favorites and price text. The redundant unit-buyout phrase is removed; the amount still means one item's lowest buyout.
Unavailable values remain distinct from zero and quantities/source timestamps are unchanged.

## Release acceptance and rollout

Run the README checks, including `weekly.test.mjs` and isolated HTTPS browser acceptance. Fixture writes test inference,
manual exclusion across reload/scans, restored automatic mode, historical evidence, weekly reset/concurrency,
equipment fallback and touch dismissal. Viewport/touch emulation covers 320/390/1440px and a long account name;
it is not a physical-phone check. Production writes are not used for tests.

Apply D1 migration 0004 before Worker deployment, then deploy the Worker and merge/publish through the existing
GitHub Actions collection/state-recovery/Pages workflow. The migration only adds a table and index. Authentication,
OAuth callback, infrastructure ownership, retention and scheduled collection remain unchanged. No database reset.

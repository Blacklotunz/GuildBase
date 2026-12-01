> Historical release audit. Current production behavior and setup: [MAGAZ v1 release](v1-release.md) and [README](../README.md). Weekly quotas and verified final-boss inference supersede the former rolling/manual-only rules.

# Istanzie / Quando? — December 2026

## Catalog audit

Before: 9/35 catalog entries had recommended ranges; 26 were intentionally null.
The original API definitions attest names and boss statistics, not recommended levels.
The missing ranges were missing source coverage, not a rendering or numeric parsing defect.
No stored instance identifier has changed.

After: 35/35 have sourced recommended ranges; 26 recovered; no unresolved ranges.
Existing nine Blizzard ranges are retained. The other ranges use Forever Mastery's
[client-derived Group Finder table](https://forevermastery.com/en/tools/leveling), checked
2026-12-01, updated 2026-11-05, documented client build 1.60.1.70888. The source distinguishes
recommended ranges from entry requirements (for example its Maraudon page gives 46–55
recommended and entry level 25). We do not substitute the entry requirement or early
listing tolerance for the lower recommended boundary.

The [Wowhead Forever overview](https://www.wowhead.com/forever/guide/dungeons-overview-locations-details)
supplies zones and direct instance links. Its summary, body and the client-derived table
disagree on several returning ranges. We consistently use the documented client-derived
recommendations for returning instances, rather than mixing Classic-era tables or conflicting
summary rows. `range_source`, verification date and original source name identify each recovery.
This verifies source coverage; it is not an independent in-game measurement.

Explicit name mappings preserve stored IDs: Deadmines → the-deadmines; Sunken Temple →
temple-of-atalhakkar; Scarlet Monastery hyphenated wings → existing colon-named wings;
Stratholme Main/Service Gate → live/dead; Dire Maul parenthesized wings → east/north/west.

26 entries have verified direct Wowhead instance pages. Wings use their shared instance page,
not an invented wing identifier. No verified direct match was found for these nine new instances,
so their More details links are omitted: Hall of Thanes, Ruins of Lordaeron,
Excavation Site: Wetlands, City of Dalaran, The Drowned City, Krol'dok Stronghold,
Alcaz Prison, Blackmaw Hold, Shaper's Terrace.

## Behavior

The default combines the displayed character's inclusive recommended level range with absence
of a retained manual full-completion confirmation. Boss statistics do not count as completion.
The two filters remain independent; manual bands are half-open. Unknown ranges have an explicit
filter and cannot establish Missing eligibility. The current catalog has no unknown ranges;
that state is covered using isolated fixtures.

Completed includes retained confirmed characters even above the range. Missing uses current
guild character visibility, current levels and verified recommended ranges. Confirmed alts
remain discoverable as completion records. Confirmation retention and server ownership checks
are unchanged. Corrections and character switches refresh the combined results. Success feedback
is outside cards so it survives a card disappearing from the filtered list.

The server generates today plus six Rome calendar dates, future start times only. Previously
stored future groups remain in D1 and enter the visible slots when their date enters the window.
The browser removes started slots and refreshes the agenda at Rome midnight and on foreground
return; failures retain the previous snapshot with honest stale feedback. Rome DST conversion
uses the existing Intl-based server implementation. No database migration or booking deletion.

Quota/schedule decision pending: production still enforces six proposals per Battle.net account
in a rolling fourteen-day window, including cancelled proposals. The UI shows the returned
server usage, limit, scope and window. Departures remain Tue/Thu/Sat/Sun at 21:00/23:00.

## Recovered recommended ranges

| Instance (stable catalog name) | Recommended levels |
| --- | --- |
| Ragefire Chasm | 13–18 |
| Wailing Caverns | 15–24 |
| The Deadmines | 17–26 |
| Shadowfang Keep | 20–30 |
| Stormwind Stockade | 24–32 |
| Blackfathom Deeps | 24–32 |
| Gnomeregan | 29–38 |
| Scarlet Monastery: Graveyard | 30–38 |
| Scarlet Monastery: Library | 33–41 |
| Scarlet Monastery: Armory | 36–44 |
| Scarlet Monastery: Cathedral | 38–46 |
| Razorfen Kraul | 29–38 |
| Razorfen Downs | 37–46 |
| Uldaman | 41–51 |
| Zul'Farrak | 44–54 |
| Maraudon | 46–55 |
| The Temple of Atal'Hakkar | 50–60 |
| Blackrock Depths | 52–60 |
| Lower Blackrock Spire | 55–60 |
| Upper Blackrock Spire | 59–60 |
| Scholomance | 58–60 |
| Stratholme: Live | 58–60 |
| Stratholme: Dead | 58–60 |
| Dire Maul: East | 54–60 |
| Dire Maul: North | 56–60 |
| Dire Maul: West | 56–60 |

> Historical release audit. Current production behavior and setup: [MAGAZ v1 release](v1-release.md) and [README](../README.md). Verified final-boss inference supersedes the former manual-only rule. The booking/metadata draft removes the historical proposal cap.

# MAGAZ polish release

One displayed character reuses `main_id` / `mainId` and preserves all previous selection IDs. The selector lists every verified owned character. Only the displayed character appears on Home, personal daily progress, normal guild lists and profession rankings. Booking history retains original character IDs; editing an existing reservation retains its character. Public agenda adds only a flat `hidden_character_ids` presentation list, without account IDs, identity or character groupings. No authorization decision uses it. Accounts without a saved choice keep the existing fallback behavior.

Light/dark colors use shared CSS variables. Device preference is the default; `magaz.theme` stores an optional browser override. The manifest is relative to each existing app path, with standalone display and no service worker/offline cache. OAuth domains and callback are unchanged.

Logo source: the supplied WhatsApp JPEG dated 30 November 2026. Built-in imagegen prepared a transparent cutout using this prompt: "Exact preservation production cutout of the attached MAGAZ logo, NOT a redesign. Keep every original line, irregular hand-drawn MAGAZ letter, helmet shape, shading and green hop color and texture. Remove ONLY the exterior white paper background and the white spaces around and between the lettering, making them transparent. Keep the white helmet and white horns inside their black outlines opaque white. Keep the original overall aspect ratio and original artwork positions. Do not add, redraw, beautify or restyle anything. Full hop helmet plus original lettering, uncropped, on transparent background."

Saved optimized assets: `web/logo-light.svg`, `web/logo-dark.svg`, `web/icon-180.png`, `web/icon-192.png`, `web/icon-512.png`. The SVGs embed the same optimized raster artwork; only the lettering crop has a dark-theme color filter, leaving green artwork unchanged.

Focused verification: 41 JavaScript tests, five deployment tests, isolated HTTPS mobile/desktop browser checks with authentication, ownership, previous multi-character preferences, displayed-character switching/reload, hidden alts, two themes, existing reservation character retention and logout. Production read-only smoke checks are performed after publishing. Real user login is not automated during this polish release.

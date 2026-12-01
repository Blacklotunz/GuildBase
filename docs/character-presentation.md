# Character presentation

Navigation labels are presentation only: all eight original route hashes remain unchanged.
Shared summaries and read-only member details never write account preferences. The existing
`mainId` preference still selects the displayed character on all devices.

Race and gender come from the already collected, identity-checked Forever profile. Optional
values retain their own observation timestamp across failed refreshes and expire under the
existing retention policy. The generic race and class portraits are vendored game UI assets;
their sources and hashes are recorded in `game-assets.json`. Rendering does not call Blizzard.

The live profile probe returned a scalar `experience`, with no current-level maximum. No XP
percentage is published or inferred. A specialization link alone does not establish an active
specialization. Only an explicit `active_spec` object, if supplied by the existing profile, is
exposed as verified. Missing fields remain absent.

Equipment `requirements.level.value` means the required character level, not item level.
Only an explicit equipment `level.value` is exposed as item level. The live samples supplied
API media links rather than direct image URLs, so equipment uses compact fallback icons.

Profession rows rank current points, use name then stable ID to order ties, and display three
entries without assigning different scores to ties. Unknown points remain distinct from zero.

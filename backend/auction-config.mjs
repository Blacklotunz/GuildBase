// Verified 2026-12-01: Forever AH /v1/houses key 18 -> EU real house 110.
// Blizzard repeats AH exports across rulesets: provider ruleset_id=2 does NOT
// identify the market. House 110 is PvP Alliance; never use the unified house.
export const MARKET = Object.freeze({
  provider: "Forever AH",
  origin: "https://forever-ah.com",
  house_key: 18,
  house_id: 110,
  region: "eu",
  house_type: "real",
  house_name: "Alliance Auction House",
  label: "Forever · Europa · PvP · Alliance",
  fresh_ms: 15 * 60 * 1000,
});

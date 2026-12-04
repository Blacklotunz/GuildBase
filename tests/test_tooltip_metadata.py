import copy
import json
import unittest
from datetime import timedelta
from test_metadata_cache import Client, state, refresh
from test_collector import NOW
from collector.collect import refresh_craftable_details, prune_state, combat_metadata, public_projection, iso


class TooltipMetadataTests(unittest.TestCase):
    def test_existing_cache_enriches_only_crafted_items_once_and_survives_retention(self):
        s, c = state(), Client()
        refresh(s, c, NOW)
        item = s["craftable_item_details"]["910"]
        for field in list(item):
            if field.startswith("combat_") or field == "item_level":
                del item[field]
        c.calls.clear()
        refresh(s, c, NOW + timedelta(hours=1))
        self.assertEqual([x[0] for x in c.calls], ["/data/wow/item/910"])
        self.assertEqual(s["craftable_item_details"]["910"]["combat_stats_status"], "available")
        self.assertNotIn("combat_stats_checked", s["craftable_item_details"]["2840"])
        s = json.loads(json.dumps(s))
        prune_state(s, NOW + timedelta(days=2), 23)
        self.assertTrue(s["members"]["1"]["primary_professions"][0]["known_recipes"])
        c.calls.clear()
        refresh(s, c, NOW + timedelta(days=2))
        self.assertEqual(c.calls, [])

    def test_non_equipment_absence_is_success_and_unknown_statistics_back_off(self):
        s, c = state(), Client()
        c.payloads["/data/wow/item/910"] = {"id": 910, "name": "Copper Widget", "quality": {"type": "COMMON"}, "inventory_type": {"type": "NON_EQUIP"}}
        refresh(s, c, NOW)
        self.assertEqual(s["craftable_item_details"]["910"]["combat_stats_status"], "none")
        c.calls.clear()
        refresh(s, c, NOW + timedelta(days=4))
        self.assertEqual(c.calls, [])
        # Same named/quality response without category/stat evidence is unknown.
        s, c = state(), Client()
        del c.payloads["/data/wow/item/910"]["level"]
        refresh(s, c, NOW)
        self.assertEqual(s["craftable_item_details"]["910"]["combat_stats_status"], "unavailable")
        c.calls.clear();refresh(s, c, NOW + timedelta(hours=23));self.assertEqual(c.calls, [])
        refresh(s, c, NOW + timedelta(days=1));self.assertEqual([x[0] for x in c.calls], ["/data/wow/item/910"])

    def test_partial_or_failed_stats_refresh_preserves_values_and_original_timestamps(self):
        s, c = state(), Client()
        c.payloads["/data/wow/item/910"]["preview_item"] = {"armor": 7, "stats": [{"type": {"name": "Stamina"}, "value": 3}]}
        refresh(s, c, NOW)
        original = copy.deepcopy(s["craftable_item_details"]["910"])
        c.payloads["/data/wow/item/910"]["preview_item"] = {"stats": [{"type": {"name": "Stamina"}, "value": 4}, None]}
        refresh(s, c, NOW + timedelta(days=30))
        current = s["craftable_item_details"]["910"]
        for key in ("stats", "armor", "observed_at", "combat_stats_observed_at"):
            self.assertEqual(current[key], original[key])
        self.assertEqual(current["combat_stats_status"], "unavailable")
        c.payloads["/data/wow/item/910"] = None
        refresh(s, c, NOW + timedelta(days=31))
        current = s["craftable_item_details"]["910"]
        self.assertEqual(current["stats"], original["stats"])
        self.assertEqual(current["combat_stats_status"], "unavailable")
        self.assertEqual(current["combat_stats_observed_at"], original["combat_stats_observed_at"])

    def test_nested_allowlist_zero_missing_and_expiry(self):
        s, c = state(), Client();refresh(s, c, NOW)
        s["craftable_item_details"]["910"].update(armor=0, required_level=0, stats=[{"name": "Stamina", "value": 3, "owner": "private"}, {"name": "Bad", "value": float("inf")}], owner="private")
        prune_state(s, NOW, 23)
        entry=s["craftable_item_details"]["910"]
        self.assertEqual(entry["stats"], [{"name": "Stamina", "value": 3}])
        self.assertEqual(entry["armor"], 0);self.assertEqual(entry["required_level"], 0)
        self.assertNotIn("private", json.dumps(s))
        prune_state(s, NOW + timedelta(days=91), 23)
        self.assertEqual(s["craftable_item_details"], {})
        self.assertEqual(combat_metadata({"id": 1})[1], "unavailable")

    def test_bounded_enrichment_measurement(self):
        # Nine already-cached crafted definitions, seven-day recipe/core caches remain valid.
        s, c = state(), Client();refresh(s, c, NOW)
        s["members"]["1"]["primary_professions"][0]["known_recipes"] = [{"id": i} for i in range(1000,1009)]
        for i in range(1000,1009):
            s["craftable_recipe_details"][str(i)]={"crafted_item_id":i+1000,"reagents":[],"checked_at":iso(NOW),"failed":False}
            s["craftable_item_details"][str(i+1000)]={"name":"Fixture item", "quality":"COMMON", "checked_at":iso(NOW),"failed":False}
            c.payloads[f"/data/wow/item/{i+1000}"]={"id":i+1000,"name":"Fixture item","quality":{"type":"COMMON"},"item_class":{"id":7}}
        c.calls.clear();counts=[]
        for hour in (1,2,3,4):
            before=len(c.calls);refresh_craftable_details(s,c,NOW+timedelta(hours=hour),3,[]);counts.append(len(c.calls)-before)
        self.assertEqual(counts,[3,3,3,0])
        self.assertEqual(len({x[0] for x in c.calls}),9)

    def test_nested_requirements_and_stable_stat_identifiers_survive_allowlist(self):
        fields, status = combat_metadata({"preview_item":{"requirements":{"level":{"value":5}},"level":{"value":12},"stats":[{"type":{"id":7,"type":"STAMINA","name":"Stamina"},"value":3}]}})
        self.assertEqual(status,"available")
        self.assertEqual(fields["required_level"],5)
        self.assertEqual(fields["stats"],[{"name":"Stamina","value":3,"id":7,"type":"STAMINA"}])
        s,c=state(),Client();refresh(s,c,NOW);s["craftable_item_details"]["910"].update(fields);prune_state(s,NOW,23)
        self.assertEqual(s["craftable_item_details"]["910"]["stats"],fields["stats"])

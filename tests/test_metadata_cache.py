"""Static definitions are shared; learned recipes and personal observations are not."""
import copy
import unittest
from datetime import timedelta
from test_collector import NOW, result
from collector.collect import (refresh_craftable_details, refresh_item_media, prune_state,
                               metadata_policy, iso)


class Client:
    timeout = 20
    def __init__(self):
        self.calls = []
        self.payloads = {
            "/data/wow/recipe/900": {"id": 900, "crafted_item": {"id": 910}, "reagents": [{"reagent": {"id": 2840}, "quantity": 2}]},
            "/data/wow/item/910": {"id": 910, "name": "Copper Dagger", "quality": {"type": "RARE"}, "level": 12},
            "/data/wow/item/2840": {"id": 2840, "name": "Copper Bar", "quality": {"type": "COMMON"}},
            "/data/wow/media/item/910": {"id": 910, "assets": [{"key": "icon", "value": "https://render.worldofwarcraft.com/forever-eu/icons/56/133760.jpg"}]},
        }
    def get(self, path, namespace, locale):
        self.calls.append((path, namespace, locale))
        value = self.payloads.get(path)
        return result(value or {}, value is not None)


def state():
    return {"members": {"1": {"last_seen_at": iso(NOW), "freshness": {"professions": iso(NOW), "equipment": iso(NOW)}, "primary_professions": [{"known_recipes": [{"id": 900}]}], "equipment": [{"item_id": 910}]}}, "events": [], "scans": []}


def refresh(s, c, now, config=None):
    diagnostics = []
    refresh_craftable_details(s, c, now, 10, diagnostics, config)
    refresh_item_media(s, c, now, 10, diagnostics, config)
    return diagnostics


class MetadataCacheTests(unittest.TestCase):
    def test_unknown_shared_metadata_is_reused_after_state_recovery_and_expires(self):
        import json
        s, c = state(), Client()
        refresh(s, c, NOW)
        self.assertEqual(len(c.calls), 4)
        self.assertTrue(all(x[1:] == ("static-forever-eu", "en_US") for x in c.calls))
        restored = json.loads(json.dumps(s))
        restored["members"]["2"] = copy.deepcopy(restored["members"]["1"])
        refresh(restored, c, NOW + timedelta(days=24))
        self.assertEqual(len(c.calls), 4)
        refresh(restored, c, NOW + timedelta(days=30))
        self.assertEqual(len(c.calls), 8)
        self.assertEqual(c.timeout, 20)

    def test_partial_and_failed_refresh_preserve_values_and_observation_then_back_off(self):
        s, c = state(), Client()
        refresh(s, c, NOW)
        original = copy.deepcopy(s)
        c.payloads["/data/wow/recipe/900"] = {"id": 900, "reagents": []}
        c.payloads["/data/wow/item/910"] = {"id": 910}
        c.payloads["/data/wow/item/2840"] = None
        c.payloads["/data/wow/media/item/910"] = None
        diagnostics = refresh(s, c, NOW + timedelta(days=30))
        for cache, key in [("craftable_recipe_details", "900"), ("craftable_item_details", "910"), ("craftable_item_details", "2840"), ("item_media", "910")]:
            self.assertTrue(s[cache][key]["failed"])
            self.assertEqual(s[cache][key]["observed_at"], original[cache][key]["observed_at"])
            for field in ("reagents", "crafted_item_id", "quality", "name", "url"):
                if field in original[cache][key]:
                    self.assertEqual(s[cache][key][field], original[cache][key][field])
        self.assertTrue(all(x["outcome"] == "optional_unavailable" for x in diagnostics))
        count = len(c.calls)
        refresh(s, c, NOW + timedelta(days=30, hours=23))
        self.assertEqual(len(c.calls), count)
        refresh(s, c, NOW + timedelta(days=31))
        self.assertGreater(len(c.calls), count)

    def test_retention_separates_static_data_and_removes_personal_nested_fields(self):
        s, c = state(), Client()
        refresh(s, c, NOW)
        s["craftable_recipe_details"]["900"]["crafters"] = ["private-owner"]
        s["craftable_recipe_details"]["900"]["reagents"][0]["owner"] = "private-owner"
        prune_state(s, NOW + timedelta(days=24), 23)
        self.assertEqual(s["members"], {})
        self.assertIn("900", s["craftable_recipe_details"])
        self.assertNotIn("private-owner", str(s))
        # Failure checks cannot retain a successful definition indefinitely.
        s["craftable_item_details"]["910"].update(checked_at=iso(NOW + timedelta(days=90)), failed=True)
        prune_state(s, NOW + timedelta(days=91), 23)
        self.assertEqual(s["craftable_item_details"], {})
        self.assertEqual(s["item_media"], {})

    def test_configurable_refresh_budget_and_unavailable_backoff(self):
        s, c = state(), Client()
        diagnostics = []
        refresh_craftable_details(s, c, NOW, 1, diagnostics)
        self.assertEqual(len(c.calls), 1)
        refresh(s, c, NOW)
        count = len(c.calls)
        refresh(s, c, NOW + timedelta(days=2), {"metadata_refresh_days": 2})
        self.assertEqual(len(c.calls), count + 4)
        self.assertEqual(metadata_policy({"metadata_failure_retry_seconds": 1})["retry_seconds"], 3600)

    def test_legacy_observation_is_not_retimestamped_by_a_failed_refresh(self):
        s, c = state(), Client()
        refresh(s, c, NOW)
        del s["craftable_recipe_details"]["900"]["observed_at"]
        c.payloads["/data/wow/recipe/900"] = None
        refresh(s, c, NOW + timedelta(days=30))
        self.assertEqual(s["craftable_recipe_details"]["900"]["observed_at"], iso(NOW))

    def test_partial_optional_recipe_names_are_retained_without_inventing_new_bindings(self):
        s, c = state(), Client()
        c.payloads["/data/wow/recipe/900"]["crafted_item"].update(name="Copper Dagger", quality={"type": "RARE"})
        c.payloads["/data/wow/recipe/900"]["reagents"][0]["reagent"]["name"] = "Copper Bar"
        refresh(s, c, NOW)
        c.payloads["/data/wow/recipe/900"]["crafted_item"] = {"id": 910, "name": ""}
        del c.payloads["/data/wow/recipe/900"]["reagents"][0]["reagent"]["name"]
        refresh(s, c, NOW + timedelta(days=30))
        recipe = s["craftable_recipe_details"]["900"]
        self.assertEqual(recipe["crafted_item_name"], "Copper Dagger")
        self.assertEqual(recipe["reagents"][0]["name"], "Copper Bar")
        c.payloads["/data/wow/recipe/900"]["crafted_item"] = {"id": 999}
        refresh(s, c, NOW + timedelta(days=60))
        self.assertNotIn("crafted_item_name", s["craftable_recipe_details"]["900"])

    def test_static_source_outage_stops_remaining_recipe_and_item_requests(self):
        s, c = state(), Client()
        refresh(s, c, NOW)
        c.payloads["/data/wow/recipe/900"] = None
        c.calls.clear()
        refresh_craftable_details(s, c, NOW + timedelta(days=30), 100, [])
        self.assertEqual(len(c.calls), 1)

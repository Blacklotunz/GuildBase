"""Aggregate-only, no-network metadata benchmark; optional --source BASELINE_TREE."""
import argparse
import copy
import importlib.util
import json
from pathlib import Path
import sys
import time
from datetime import timedelta
ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]
from test_collector import NOW, CONFIG, CollectorTests, FakeClient, result
from test_metadata_cache import Client


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT)
    args = parser.parse_args()
    spec = importlib.util.spec_from_file_location("bench_collector", args.source / "collector/collect.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    config = CONFIG | {"locale": "en_US", "retention_days": 23, "metadata_retention_days": 83, "item_media_max_requests": 10}
    responses = CollectorTests().scan_responses()
    responses["/profile/wow/character/muriz-zone/professions"].data["primaries"][0]["known_recipes"] = [{"id": 900, "name": "Copper Dagger"}]
    responses["/profile/wow/character/muriz-zone/equipment"].data["equipped_items"][0]["item"]["id"] = 910
    responses.update({key: result(value) for key, value in Client().payloads.items()})
    output = {}
    def scan(name, state, now):
        start = time.perf_counter()
        updated, public = module.collect(config, state, now, FakeClient(copy.deepcopy(responses)))
        requests = updated["scans"][-1]["requests"]
        static = [r for r in requests if r["dataset"] in ("craftable_recipe", "craftable_item", "item_media")]
        output[name] = {"dynamic_requests": len(requests)-len(static), "static_requests": len(static), "static_hits": 4-len(static), "fixture_cpu_ms": round((time.perf_counter()-start)*1000, 3)}
        return updated
    cold = scan("cold", module.empty_state(NOW), NOW)
    scan("warm_one_hour", copy.deepcopy(cold), NOW + timedelta(hours=1))
    scan("warm_eight_days", copy.deepcopy(cold), NOW + timedelta(days=8))
    aged = copy.deepcopy(cold)
    # Model normal artifact pruning before the next valid current roster arrives.
    module.prune_state(aged, NOW + timedelta(days=24), 23)
    scan("recovered_day24", aged, NOW + timedelta(days=24))
    scan("expired_day30", copy.deepcopy(cold), NOW + timedelta(days=30))
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()

import copy
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from collector.collect import ApiResult, collect, empty_state, merge_member, public_projection, write_json, dungeon_statistics, prune_state, profile_details, equipment_list, refresh_item_media


NOW = datetime(2026, 11, 22, 12, 0, tzinfo=timezone.utc)
CONFIG = {
    "guild": {"name": "Il Magazzino", "slug": "il-magazzino", "region": "eu", "ruleset": "PvP"},
    "locale": "it_IT",
    "namespace": "profile-forever-eu",
    "retention_days": 30,
    "event_days": 7,
    "request_timeout_seconds": 20,
    "roster_partial_ratio": 0.75,
}
MEMBER = {
    "id": "101",
    "slug": "muriz-zone",
    "name": "Muriz Zone",
    "class": {"id": 1, "name": "Guerriero", "slug": "warrior", "color": "#c79c6e"},
    "level": 25,
}


def result(data, ok=True):
    return ApiResult(ok=ok, status=200 if ok else 503, data=data if ok else None, headers={}, error=None if ok else "HTTP 503")


def professions(primary=92):
    return result({
        "primaries": [{"profession": {"id": 164, "name": "Forgiatura"}, "skill_points": primary, "max_skill_points": 150}],
        "secondaries": [{"profession": {"id": 185, "name": "Cucina"}, "skill_points": 45, "max_skill_points": 150}],
    })


def equipment(item_id=1):
    return result({"equipped_items": [{"slot": {"type": "HEAD"}, "item": {"id": item_id}, "name": f"Elmo {item_id}"}]})


class FakeClient:
    def __init__(self, responses):
        self.responses = responses

    def authenticate(self):
        return None

    def get(self, path, _namespace, _locale):
        return self.responses.get(path, result({}, ok=False))


class CollectorTests(unittest.TestCase):
    def test_shared_item_media_cache_preserves_valid_url_timestamp_on_failure_and_expires(self):
        from datetime import timedelta
        state = self.first_state()
        state['members']['102'] = copy.deepcopy(state['members']['101'])
        url = 'https://render.worldofwarcraft.com/forever-eu/icons/56/133760.jpg'
        class MediaClient:
            calls = 0
            fail = False
            def get(self, path, namespace, locale):
                self.calls += 1
                return result({}, False) if self.fail else result({'id': 1, 'assets': [{'key': 'icon', 'value': url}]})
        client = MediaClient()
        diagnostics = []
        refresh_item_media(state, client, NOW, 10, diagnostics)
        self.assertEqual(client.calls, 1)
        self.assertEqual(state['item_media']['1']['url'], url)
        original = state['item_media']['1']['observed_at']
        refresh_item_media(state, client, NOW + timedelta(days=1), 10, diagnostics)
        self.assertEqual(client.calls, 1)
        client.fail = True
        refresh_item_media(state, client, NOW + timedelta(days=8), 10, diagnostics)
        self.assertEqual(state['item_media']['1']['url'], url)
        self.assertEqual(state['item_media']['1']['observed_at'], original)
        self.assertEqual(diagnostics[-1]['outcome'], 'optional_unavailable')
        self.assertNotIn('Authorization', str(diagnostics))
        prune_state(state, NOW + timedelta(days=31), 30)
        self.assertNotIn('1', state['item_media'])

    def test_optional_profile_fields_do_not_infer_xp_or_specialization(self):
        stamp = '2026-11-22T12:00:00Z'
        fields = profile_details({'race': {'id': 3, 'name': 'Dwarf'}, 'gender': {'type': 'MALE'}, 'experience': 53039,
                                 'specializations': {'key': {'href': '/specializations'}}}, stamp)
        self.assertEqual(fields, {'race': {'id': 3, 'name': 'Dwarf', 'observed_at': stamp},
                                 'gender': {'type': 'MALE', 'observed_at': stamp}})
        state = self.first_state()
        state['members']['101'].update(fields)
        merge_member(state, MEMBER, '2026-11-23T12:00:00Z', result({}, False), result({}, False), profile_ok=False)
        projected = public_projection(state, CONFIG, NOW, 'partial', '')['members'][0]
        self.assertEqual(projected['race']['observed_at'], stamp)
        self.assertNotIn('experience', projected)
        self.assertNotIn('specialization', projected)
        state['members']['101']['last_seen_at'] = '2027-01-01T12:00:00Z'
        prune_state(state, datetime(2027, 1, 1, tzinfo=timezone.utc), 30)
        self.assertNotIn('race', state['members']['101'])

    def test_equipment_required_level_is_not_item_level(self):
        payload = {'equipped_items': [{'slot': {'type': 'HEAD'}, 'item': {'id': 1}, 'name': 'Azure Silk Hood',
                                      'requirements': {'level': {'value': 24}}}]}
        self.assertNotIn('item_level', equipment_list(payload)[0])
        payload['equipped_items'][0]['level'] = {'value': 29}
        self.assertEqual(equipment_list(payload)[0]['item_level'], 29)

    def test_dungeon_evidence_is_strict_boss_mapping_not_completion(self):
        payload={'categories':[{'sub_categories':[{'statistics':[
            {'id':63573,'name':'Durgen Dirgehammer Kills (Hall of Thanes)','quantity':1.0,'last_updated_timestamp':1795428244000},
            {'id':63571,'name':"Rath'mael Kills (Ruins of Lordaeron)",'quantity':0},
            {'id':15027,'name':'Bazzalan','quantity':5},
            {'id':63570,'name':'Localized or changed name','quantity':9}]}]}]}
        evidence=dungeon_statistics(payload,'2026-11-30T17:00:00Z')
        self.assertEqual(len(evidence),2)
        self.assertEqual(evidence[0]['dungeon_id'],'hall-of-thanes')
        self.assertEqual(evidence[0]['kind'],'boss_statistic')
        self.assertEqual(evidence[1]['count'],0)
        self.assertNotIn('completed', evidence[0])
        self.assertEqual(evidence[0]['source_updated_at'],'2026-11-23T10:04:04Z')

    def test_dungeon_failures_keep_timestamp_empty_is_known_and_wrong_character_rejected(self):
        responses=self.scan_responses()
        endpoint='/profile/wow/character/muriz-zone/achievements/statistics'
        state=self.first_state()
        state['members']['101']['dungeon_evidence']=[{'dungeon_id':'hall-of-thanes','kind':'boss_statistic'}]
        state['members']['101']['freshness']['dungeons']='2026-11-21T12:00:00Z'
        responses[endpoint]=result({},ok=False)
        state,public=collect(CONFIG,state,NOW,FakeClient(responses))
        self.assertEqual(public['scan']['status'],'partial')
        self.assertEqual(state['members']['101']['freshness']['dungeons'],'2026-11-21T12:00:00Z')
        self.assertEqual(len(state['members']['101']['dungeon_evidence']),1)
        responses[endpoint]=result({'character':{'id':999},'categories':[]})
        state,_=collect(CONFIG,state,NOW,FakeClient(responses))
        self.assertEqual(state['scans'][-1]['requests'][-1]['outcome'],'failed')
        responses[endpoint]=result({'character':{'id':101},'categories':[{'statistics':None}]})
        state,_=collect(CONFIG,state,NOW,FakeClient(responses))
        self.assertEqual(state['members']['101']['freshness']['dungeons'],'2026-11-21T12:00:00Z')
        responses[endpoint]=result({'character':{'id':101},'categories':[]})
        state,public=collect(CONFIG,state,NOW,FakeClient(responses))
        self.assertEqual(state['scans'][-1]['requests'][-1]['outcome'],'empty')
        self.assertEqual(state['members']['101']['dungeon_evidence'],[])
        self.assertIn('dungeons', public['members'][0]['freshness'])
        from datetime import timedelta
        state['members']['101']['last_seen_at']=(NOW+timedelta(days=31)).isoformat()
        prune_state(state,NOW+timedelta(days=31),30)
        self.assertNotIn('dungeons',state['members']['101']['freshness'])

    def first_state(self):
        state = empty_state(NOW)
        merge_member(state, MEMBER, "2026-11-22T12:00:00Z", professions(), equipment())
        return state

    def test_first_scan_has_roster_without_events(self):
        state = self.first_state()
        public = public_projection(state, CONFIG, NOW, "ok", "Scansione completata.")
        self.assertEqual(public["member_count"], 1)
        self.assertEqual(public["events"], [])

    def test_level_and_profession_increase_create_two_events(self):
        state = self.first_state()
        changed = copy.deepcopy(MEMBER)
        changed["level"] = 26
        merge_member(state, changed, "2026-11-22T15:00:00Z", professions(100), equipment())
        self.assertEqual({event["kind"] for event in state["events"]}, {"level", "profession:164"})

    def test_identical_scan_does_not_duplicate_events(self):
        state = self.first_state()
        changed = copy.deepcopy(MEMBER)
        changed["level"] = 26
        merge_member(state, changed, "2026-11-22T15:00:00Z", professions(100), equipment())
        merge_member(state, changed, "2026-11-22T18:00:00Z", professions(100), equipment())
        self.assertEqual(len(state["events"]), 2)

    def test_partial_profession_error_updates_level_and_keeps_professions(self):
        state = self.first_state()
        changed = copy.deepcopy(MEMBER)
        changed["level"] = 26
        merge_member(state, changed, "2026-11-22T15:00:00Z", result({}, ok=False), result({}, ok=False))
        stored = state["members"]["101"]
        self.assertEqual(stored["level"], 26)
        self.assertEqual(stored["primary_professions"][0]["current"], 92)
        self.assertEqual(stored["freshness"]["professions"], "2026-11-22T12:00:00Z")

    def test_unreachable_source_keeps_last_valid_data(self):
        state = self.first_state()
        client = FakeClient({
            "/data/wow/guild/il-magazzino/roster": result({}, ok=False),
        })
        state, public = collect(CONFIG, state, NOW, client)
        self.assertEqual(public["scan"]["status"], "error")
        self.assertEqual(public["member_count"], 1)
        self.assertEqual(state["members"]["101"]["level"], 25)

    def test_public_file_excludes_raw_equipment_and_scan_history(self):
        public = public_projection(self.first_state(), CONFIG, NOW, "ok", "ok")
        serialized = json.dumps(public)
        self.assertEqual(set(public["members"][0]["equipment"][0]), {"slot", "item_id", "name"})
        self.assertNotIn('"scans"', serialized)

    def test_atomic_json_write(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "nested" / "value.json"
            write_json(path, {"ok": True})
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), {"ok": True})

    def test_locale_migration_preserves_identity_and_does_not_emit_changes(self):
        state = self.first_state()
        translated = professions()
        translated.data["primaries"][0]["profession"]["name"] = "Blacksmithing"
        translated.data["secondaries"][0]["profession"]["name"] = "Cooking"
        merge_member(state, MEMBER, "2026-11-23T00:05:00Z", translated, equipment())
        self.assertEqual(state["events"], [])
        self.assertEqual(len(state["members"]["101"]["primary_professions"]), 1)
        self.assertEqual(state["members"]["101"]["primary_professions"][0]["id"], 164)

    def test_secondary_gain_after_failure_uses_previous_valid_observation(self):
        state = self.first_state()
        merge_member(state, MEMBER, "2026-11-22T23:00:00Z", result({}, ok=False), equipment())
        updated = professions()
        updated.data["secondaries"][0]["skill_points"] = 50
        merge_member(state, MEMBER, "2026-11-23T00:05:00Z", updated, equipment())
        event = state["events"][0]
        self.assertEqual(event["kind"], "profession:185")
        self.assertEqual(event["detail"]["profession"], "Cooking")
        self.assertEqual(event["detail"]["observed_since"], "2026-11-22T12:00:00Z")
        merge_member(state, MEMBER, "2026-11-23T03:05:00Z", updated, equipment())
        self.assertEqual(len(state["events"]), 1)

    def test_missing_skill_keeps_previous_value_and_original_timestamp(self):
        state = self.first_state()
        updated = professions()
        del updated.data["primaries"][0]["skill_points"]
        merge_member(state, MEMBER, "2026-11-23T00:05:00Z", updated, equipment())
        skill = state["members"]["101"]["primary_professions"][0]
        self.assertEqual(skill["current"], 92)
        self.assertEqual(skill["observed_at"], "2026-11-22T12:00:00Z")
        self.assertEqual(state["events"], [])

    def test_legacy_event_names_are_english_and_full_history_is_public(self):
        state = self.first_state()
        state["events"] = [{"id": str(i), "member_id": "101", "member_name": "Muriz Zone",
            "kind": "profession:Forgiatura", "before": i, "after": i+1,
            "label": "legacy", "observed_at": "2026-11-22T12:00:00Z", "detail": {"profession": "Forgiatura"}}
            for i in range(30)]
        public = public_projection(state, CONFIG, NOW, "ok", "ok")
        self.assertEqual(len(public["events"]), 30)
        self.assertEqual(public["events"][0]["detail"]["profession"], "Blacksmithing")

    def scan_responses(self):
        return {
            "/data/wow/guild/il-magazzino/roster": result({"members": [{"character": {
                "id": 101, "name": "Muriz", "surname": "Zone", "level": 26,
                "playable_class": {"id": 1}}}]}),
            "/profile/wow/character/muriz-zone": result({"name": "Muriz", "surname": "Zone", "level": 26}),
            "/profile/wow/character/muriz-zone/professions": professions(),
            "/profile/wow/character/muriz-zone/equipment": equipment(),
            "/profile/wow/character/muriz-zone/achievements/statistics": result({'character': {'id':101}, 'categories': []}),
        }

    def test_below_ten_404_is_expected_and_details_are_retried(self):
        responses = self.scan_responses()
        responses["/data/wow/guild/il-magazzino/roster"].data["members"][0]["character"]["level"] = 9
        for suffix in ("", "/professions", "/equipment", "/achievements/statistics"):
            responses["/profile/wow/character/muriz-zone" + suffix] = ApiResult(False, 404, None, {}, "HTTP 404")
        state, public = collect(CONFIG, empty_state(NOW), NOW, FakeClient(responses))
        self.assertEqual(public["scan"]["status"], "ok")
        self.assertEqual(public["member_count"], 1)
        self.assertFalse(public["members"][0]["details_eligible"])
        self.assertEqual(public["members"][0]["level"], 9)
        self.assertEqual(public["members"][0]["primary_professions"], [])
        self.assertEqual(len(state["scans"][-1]["requests"]), 5)
        self.assertEqual(state["scans"][-1]["requests"][1]["outcome"], "unavailable_below_level_10")
        state, _ = collect(CONFIG, state, NOW, FakeClient(responses))
        self.assertEqual(len(state["scans"][-1]["requests"]), 5)
        responses["/data/wow/guild/il-magazzino/roster"].data["members"][0]["character"]["level"] = 10
        _, public = collect(CONFIG, state, NOW, FakeClient(responses))
        self.assertEqual(public["scan"]["status"], "partial")
        self.assertTrue(public["members"][0]["details_eligible"])

    def test_below_ten_server_failure_remains_unexpected_and_keeps_valid_data(self):
        responses = self.scan_responses()
        responses["/data/wow/guild/il-magazzino/roster"].data["members"][0]["character"]["level"] = 8
        for suffix in ("", "/professions", "/equipment"):
            responses["/profile/wow/character/muriz-zone" + suffix] = result({}, ok=False)
        state, public = collect(CONFIG, self.first_state(), NOW, FakeClient(responses))
        self.assertEqual(public["scan"]["status"], "partial")
        self.assertEqual(state["members"]["101"]["primary_professions"][0]["current"], 92)
        self.assertEqual(state["members"]["101"]["freshness"]["professions"], "2026-11-22T12:00:00Z")

    def test_failure_diagnostics_and_retained_timestamps(self):
        responses = self.scan_responses()
        for suffix in ("", "/professions", "/equipment"):
            responses["/profile/wow/character/muriz-zone" + suffix] = ApiResult(
                False, 503, None, {"Authorization": "secret"}, "secret token body")
        state, public = collect(CONFIG, self.first_state(), NOW, FakeClient(responses))
        requests = state["scans"][-1]["requests"]
        failures = [r for r in requests if r["outcome"] == "failed"]
        self.assertEqual(len(failures), 3)
        self.assertEqual(failures[0]["slug"], "muriz-zone")
        self.assertEqual(failures[0]["http_status"], 503)
        self.assertNotIn("secret", json.dumps(requests))
        self.assertNotIn("requests", public["scan"])
        self.assertEqual(public["scan"]["status"], "partial")
        member = state["members"]["101"]
        self.assertEqual(member["level"], 26)  # valid roster still updates level
        self.assertEqual(member["primary_professions"][0]["current"], 92)
        self.assertEqual(member["equipment"][0]["item_id"], 1)
        self.assertEqual(member["freshness"]["profile"], "2026-11-22T12:00:00Z")
        self.assertEqual(member["freshness"]["professions"], "2026-11-22T12:00:00Z")

    def test_successful_empty_professions_is_not_failure(self):
        responses = self.scan_responses()
        responses["/profile/wow/character/muriz-zone/professions"] = result({"primaries": [], "secondaries": []})
        state, public = collect(CONFIG, self.first_state(), NOW, FakeClient(responses))
        diagnostic = next(r for r in state["scans"][-1]["requests"] if r["dataset"] == "professions")
        self.assertEqual(diagnostic["outcome"], "empty")
        self.assertEqual(diagnostic["http_status"], 200)
        self.assertEqual(public["scan"]["status"], "ok")
        self.assertEqual(state["members"]["101"]["primary_professions"], [])

    def test_missing_profession_fields_preserve_previous_observation(self):
        responses = self.scan_responses()
        responses["/profile/wow/character/muriz-zone/professions"] = result({})
        state, public = collect(CONFIG, self.first_state(), NOW, FakeClient(responses))
        diagnostic = next(r for r in state["scans"][-1]["requests"] if r["dataset"] == "professions")
        self.assertEqual(diagnostic["outcome"], "failed")
        self.assertEqual(diagnostic["http_status"], 200)
        self.assertEqual(state["members"]["101"]["primary_professions"][0]["current"], 92)
        self.assertEqual(public["scan"]["status"], "partial")


if __name__ == "__main__":
    unittest.main()


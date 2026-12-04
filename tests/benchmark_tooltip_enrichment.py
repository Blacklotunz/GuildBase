"""No Blizzard calls: measure legacy enrichment with fixture responses and public ID counts."""
import argparse
import json
from pathlib import Path
import sys
from datetime import datetime, timedelta, timezone
import urllib.request
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from collector.collect import ApiResult, refresh_craftable_details, prune_state, iso


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--published",action="store_true",help="Read public snapshot IDs only; all enrichment responses remain fixtures")
    args=parser.parse_args()
    stamp=None
    if args.published:
        request=urllib.request.Request("https://mbarisione.github.io/GuildBase/data/site.json",headers={"User-Agent":"MAGAZ-draft-enrichment-count"})
        with urllib.request.urlopen(request,timeout=30) as response:data=json.load(response)
        definitions={item["recipe_id"]:item["crafted_item"]["id"] for item in data.get("craftables",[]) if type(item.get("crafted_item",{}).get("id")) is int}
        stamp=data.get("generated_at")
    else:
        definitions={i:i+1000 for i in range(1000,1009)}
    now=datetime.now(timezone.utc)
    state={"members":{"fixture":{"last_seen_at":iso(now),"freshness":{"professions":iso(now)},"primary_professions":[{"known_recipes":[{"id":i} for i in definitions]}]}},"events":[],"scans":[],"craftable_recipe_details":{str(recipe):{"crafted_item_id":item,"reagents":[],"checked_at":iso(now),"failed":False} for recipe,item in definitions.items()},"craftable_item_details":{str(item):{"name":"Fixture item","quality":"COMMON","checked_at":iso(now),"failed":False} for item in set(definitions.values())}}
    class FixtureClient:
        timeout=20
        calls=0
        def get(self,path,namespace,locale):
            assert namespace=="static-forever-eu" and locale=="en_US" and path.startswith("/data/wow/item/")
            self.calls+=1
            return ApiResult(True,200,{"id":int(path.rsplit("/",1)[-1]),"name":"Fixture item","quality":{"type":"COMMON"},"level":12},{})
    client=FixtureClient();counts=[]
    for hour in range(1,len(state["craftable_item_details"])//256+3):
        before=client.calls
        refresh_craftable_details(state,client,now+timedelta(hours=hour),256,[])
        counts.append(client.calls-before)
        state=json.loads(json.dumps(state));prune_state(state,now+timedelta(hours=hour),23,83)
        if counts[-1]==0:break
    assert client.calls==len(set(definitions.values())) and counts[-1]==0
    print(json.dumps({"mode":"fixture enrichment using public IDs" if args.published else "fixture only","public_snapshot_at":stamp,"recipes":len(definitions),"unique_crafted_items":len(set(definitions.values())),"static_requests_per_pass":counts,"blizzard_network_requests":0,"budget_per_pass":256,"time_budget_seconds":90}))


if __name__=="__main__":main()

#!/usr/bin/env python3
"""Build the dependency-free static site."""

from pathlib import Path
import hashlib
import json
import re
import shutil


ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DIST = ROOT / "dist"


def main() -> None:
    DIST.mkdir(parents=True, exist_ok=True)
    for source in WEB.iterdir():
        destination = DIST / source.name
        if source.is_dir():
            shutil.copytree(source, destination, dirs_exist_ok=True)
        else:
            shutil.copy2(source, destination)
    players = json.loads((ROOT / "players.json").read_text(encoding="utf-8"))
    validate_players(players)
    (DIST / "data").mkdir(exist_ok=True)
    (DIST / "data" / "players.json").write_text(json.dumps(players, ensure_ascii=False, indent=2), encoding="utf-8")
    shutil.copy2(ROOT / 'dungeons.json', DIST / 'data' / 'dungeons.json')
    version = hashlib.sha256((WEB / "app.js").read_bytes() + (WEB / "styles.css").read_bytes()).hexdigest()[:12]
    html = (DIST / "index.html").read_text(encoding="utf-8")
    html = html.replace('href="styles.css"', f'href="styles.css?v={version}"').replace('src="app.js"', f'src="app.js?v={version}"')
    (DIST / "index.html").write_text(html, encoding="utf-8")
    data_file = DIST / "data" / "site.json"
    if not data_file.exists():
        data_file.parent.mkdir(parents=True, exist_ok=True)
        data_file.write_text(
            '{"schema_version":1,"guild":{"name":"Il Magazzino","region":"eu","ruleset":"PvP"},'
            '"generated_at":null,"last_success_at":null,"member_count":0,'
            '"scan":{"source":"Blizzard Profile API","status":"blocked",'
            '"message":"Esegui il collector con le credenziali Blizzard per pubblicare il primo roster reale."},'
            '"events":[],"members":[],"retention_days":30}\n',
            encoding="utf-8",
        )
    print(f"Build pronto in {DIST}")


def validate_players(data):
    if data.get("version") != 1 or not isinstance(data.get("players"), list):
        raise ValueError("Invalid player mapping")
    ids, characters = set(), set()
    for player in data["players"]:
        if not isinstance(player.get("id"), str) or not player["id"] or player["id"] in ids:
            raise ValueError("Duplicate or missing player ID")
        if not isinstance(player.get("nickname"), str) or not player["nickname"].strip():
            raise ValueError("Missing nickname")
        members = player.get("character_ids")
        if not isinstance(members, list) or not members or not all(isinstance(m, str) and m for m in members):
            raise ValueError("Invalid character IDs")
        if len(members) != len(set(members)) or characters.intersection(members):
            raise ValueError("A character belongs to more than one player")
        if player.get("main_character_id") not in members:
            raise ValueError("Main must belong to player")
        ids.add(player["id"])
        characters.update(members)


if __name__ == "__main__":
    main()


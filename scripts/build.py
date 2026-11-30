#!/usr/bin/env python3
"""Build the dependency-free static site."""

from pathlib import Path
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


if __name__ == "__main__":
    main()


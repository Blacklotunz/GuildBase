"""Collect for Pages while preserving diagnostics on rejected publication."""
import json
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from collector.collect import BlizzardClient, collect, empty_state, read_json, utc_now, write_json


def publishable(public, previous_success):
    return (public.get('scan', {}).get('status') in {'ok', 'partial'}
            and bool(public.get('members'))
            and public.get('last_success_at') != previous_success)


def main():
    now = utc_now()
    config = read_json(Path('config.json'), {})
    # State artifacts expire after seven days, even if scheduling stops.
    # 23 days in the file + 7 days in storage stays within the 30-day cap.
    config['retention_days'] = min(config['retention_days'], 23)
    # Non-personal definitions: 83 days in state + seven in artifact storage.
    config['metadata_retention_days'] = min(config.get('metadata_retention_days', 90), 83)
    state = read_json(Path('state/latest.json'), empty_state(now))
    previous = state.get('last_success_at')
    credentials = [os.environ.get(n) for n in ('BLIZZARD_CLIENT_ID', 'BLIZZARD_CLIENT_SECRET')]
    client = BlizzardClient(*credentials, config['guild']['region'], config['request_timeout_seconds']) if all(credentials) else None
    state, public = collect(config, state, now, client)
    write_json(Path('state/latest.json'), state)
    usable = publishable(public, previous)
    if usable:
        write_json(Path('dist/data/site.json'), public)
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
            output.write(f'publish={str(usable).lower()}\n')
    print(json.dumps({'publish': usable, 'status': public['scan']['status']}))


if __name__ == '__main__':
    main()

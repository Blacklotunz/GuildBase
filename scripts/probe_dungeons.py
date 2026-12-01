"""One-off authenticated discovery; raw API evidence expires with its one-day artifact."""
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from collector.collect import BlizzardClient, read_json, write_json, utc_now, iso


def main():
    config = read_json(Path('config.json'), {})
    values = [os.environ.get(key) for key in ('BLIZZARD_CLIENT_ID', 'BLIZZARD_CLIENT_SECRET')]
    if not all(values):
        raise SystemExit('Required credentials are unavailable')
    client = BlizzardClient(*values, 'eu', 20)
    try:
        client.authenticate()
    except Exception:
        raise SystemExit('Authentication failed; no credentials logged')
    observations = []
    if os.environ.get('PROBE_DATASET') == 'item-media':
        for item_id in (4326, 5193, 271098, 273025, 273805, 273825, 7048):
            endpoint = f'/data/wow/media/item/{item_id}'
            response = client.get(endpoint, 'static-forever-eu', 'en_US')
            observations.append({'item_id': item_id, 'endpoint': endpoint, 'http_status': response.status,
                                 'data': response.data})
        write_json(Path('state/dungeon-probe.json'), {'observations': observations})
        print('Item media probe complete; public game assets retained for one day.')
        return
    if os.environ.get('PROBE_DATASET') == 'character-fields':
        for slug in ('muriz-zone', 'wazza-gana'):
            for suffix in ('', '/equipment'):
                endpoint = f'/profile/wow/character/{slug}{suffix}'
                response = client.get(endpoint, config['namespace'], 'en_US')
                data = response.data or {}
                fields = {k: v for k, v in data.items() if any(part in k.lower() for part in ('race', 'gender', 'spec', 'talent', 'experience', 'xp')) or k == 'level'}
                if suffix:
                    fields['equipped_items'] = (data.get('equipped_items') or [])[:2]
                observations.append({'slug': slug, 'endpoint': endpoint, 'http_status': response.status,
                                     'keys': list(data), 'fields': fields})
        write_json(Path('state/dungeon-probe.json'), {'observations': observations})
        print('Character field probe complete; only selected public game fields are retained for one day.')
        return
    routes = [(None, '/data/wow/journal-instance/index', 'static-forever-eu')]
    for achievement in (62031, 62032, 62033):
        routes.append((None, f'/data/wow/achievement/{achievement}', 'static-forever-eu'))
    for slug in ('wazza-gana', 'muriz-zone', 'moon-nez'):
        for suffix in ('encounters', 'encounters/dungeons', 'achievements', 'statistics', 'achievements/statistics'):
            routes.append((slug, f'/profile/wow/character/{slug}/{suffix}', config['namespace']))
    for slug, endpoint, namespace in routes:
        response = client.get(endpoint, namespace, 'en_US')
        observations.append({'slug': slug, 'endpoint': endpoint, 'namespace': namespace,
            'http_status': response.status, 'ok': response.ok,
            'checked_at': iso(utc_now()), 'source_updated_at': response.headers.get('last-modified'),
            'data': response.data, 'error': None if response.ok else f'HTTP {response.status}'})
    write_json(Path('state/dungeon-probe.json'), {'observations': observations})
    print('Probe complete; evidence is retained only in the one-day artifact.')


if __name__ == '__main__':
    main()

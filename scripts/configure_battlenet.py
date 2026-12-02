"""Run locally: masked client prompts, private stdin to Wrangler, no secret files."""
import argparse
import getpass
import json
import re
import secrets
from pathlib import Path

root = Path(__file__).resolve().parents[1]
try:
    from wrangler_target import target, provisioned, run
except ModuleNotFoundError:
    from scripts.wrangler_target import target, provisioned, run
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--config', default=str(root / 'backend/wrangler.toml'))
args = parser.parse_args()
selected = target(args.config)
provisioned(selected)
config = selected['path']
print('Selected Battle.net Worker: ' + selected['data']['name'])
def wrangler(args, data=None):
    return run(target(config), args, data)

existing = json.loads(wrangler(['secret', 'list']))
names = {item['name'] for item in existing}
client_id = getpass.getpass('Blizzard Client ID (hidden): ').strip()
if not re.fullmatch(r'[a-fA-F0-9]{32}', client_id):
    raise SystemExit('Client ID must be the 32-character hexadecimal value from the Blizzard client details, not the client name, account name or organizer key. Nothing was uploaded.')
client_secret = getpass.getpass('Blizzard Client Secret (hidden): ').strip()
if len(client_secret) < 16 or re.search(r'[\x00-\x20\x7f]', client_secret):
    raise SystemExit('Copy the Client Secret from the same Blizzard client details. Nothing was uploaded.')
values = {'BLIZZARD_CLIENT_ID': client_id, 'BLIZZARD_CLIENT_SECRET': client_secret}
if 'BNET_TOKEN_KEY' not in names:
    values['BNET_TOKEN_KEY'] = secrets.token_hex(32)
wrangler(['secret', 'bulk'], json.dumps(values))
print('Battle.net client credentials uploaded securely. Server token-encryption key is configured.')
print('No client values were printed, saved in the project, or added to GitHub.')

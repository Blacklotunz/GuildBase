"""Browser write acceptance only on a separately provisioned synthetic Worker/D1.

No production organizer key is read. An ephemeral test key is passed privately
to Wrangler stdin and the test subprocess environment, never printed or saved.
"""
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import time
import urllib.error
import urllib.request

config_path = Path('state/acceptance/wrangler.json')
config = json.loads(config_path.read_text(encoding='utf-8'))
production = Path('backend/wrangler.toml').read_text(encoding='utf-8')
assert config['name'] == 'guildbase-acceptance'
assert config['d1_databases'][0]['database_id'] not in re.findall(r'database_id\s*=\s*"([^"]+)"', production)
assert config['vars']['ALLOWED_ORIGINS'] == 'http://127.0.0.1:8082'
assert {m['id'] for m in config['vars']['TEST_ROSTER']['members']} == {'1', '2', '3', '4'}
npx = Path(shutil.which('npx.cmd') or shutil.which('npx'))
npx_js = npx.parent / 'node_modules/npm/bin/npx-cli.js'
command = ['node', str(npx_js)] if npx_js.exists() else [str(npx)]
key = secrets.token_hex(32)
result = subprocess.run(command + ['--yes', 'wrangler@4', 'secret', 'put', 'ORGANIZER_KEY',
    '--config', str(config_path)], input=key, text=True, encoding='utf-8', capture_output=True)
if result.returncode:
    raise SystemExit('Isolated secret setup failed; private output suppressed.')
url = os.environ['GUILDBASE_ACCEPTANCE_API_URL'].rstrip('/')
assert url.startswith('https://guildbase-acceptance.') and url.endswith('.workers.dev')
for attempt in range(10):
    try:
        request = urllib.request.Request(url + '/admin/participants', headers={
            'Authorization': 'Bearer ' + key, 'User-Agent': 'Mozilla/5.0 GuildBase acceptance'})
        with urllib.request.urlopen(request, timeout=10) as response:
            if response.status == 200:
                break
    except urllib.error.URLError:
        pass
    time.sleep(2)
else:
    raise SystemExit('Isolated organizer authentication unavailable; private output suppressed.')
print('Isolated cloud authentication ready; production credentials untouched.', flush=True)
result = subprocess.run(['node', 'tests/shared-browser.cjs'], env={**os.environ,
    'GUILDBASE_ACCEPTANCE_KEY': key})
raise SystemExit(result.returncode)

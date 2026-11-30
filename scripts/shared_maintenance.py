"""Remove expired shared records, even when Blizzard collection subsequently fails."""
import json
import urllib.request
from pathlib import Path

url = json.loads((Path(__file__).resolve().parents[1] / 'web/service.json').read_text())['api_url']
with urllib.request.urlopen(urllib.request.Request(url + '/maintenance', data=b'{}',
        headers={'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 GuildBase maintenance'}, method='POST'), timeout=30) as response:
    if response.status != 200:
        raise RuntimeError('Shared maintenance failed')
print('Shared retention cleanup completed')

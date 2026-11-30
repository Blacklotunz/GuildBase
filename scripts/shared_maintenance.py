"""Clean shared data independently from the Blizzard collection outcome."""
import json
import urllib.error
import urllib.request
from pathlib import Path


def main():
    config = Path(__file__).resolve().parents[1] / 'web/service.json'
    url = json.loads(config.read_text(encoding='utf-8')).get('api_url')
    if not url:
        print('Shared service awaiting personal deployment; cleanup skipped.')
        return
    request = urllib.request.Request(
        url.rstrip('/') + '/maintenance', data=b'{}', method='POST',
        headers={'Content-Type': 'application/json',
                 'User-Agent': 'Mozilla/5.0 GuildBase maintenance'},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if response.status != 200:
                raise RuntimeError('Unexpected cleanup status')
    except (urllib.error.URLError, TimeoutError, RuntimeError):
        # The Worker's scheduled handler and request-time cleanup remain active.
        # Calendar availability must not prevent roster collection and publication.
        print('::warning::Shared cleanup unavailable; Blizzard collection continues.')
        return
    print('Shared retention cleanup completed')


if __name__ == '__main__':
    main()

"""Validate the public bundle and relative paths before uploading to Pages."""
import json
from pathlib import Path


def validate(root=Path('dist')):
    allowed = {'index.html', 'app.js', 'styles.css', 'data/site.json'}
    actual = {p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file()}
    if actual != allowed:
        raise ValueError('Unexpected or missing public files')
    data = json.loads((root / 'data/site.json').read_text(encoding='utf-8'))
    if data['scan']['status'] not in {'ok', 'partial'} or not data['members']:
        raise ValueError('No usable roster')
    if data['member_count'] != len(data['members']):
        raise ValueError('Roster count mismatch')
    html = (root / 'index.html').read_text(encoding='utf-8')
    js = (root / 'app.js').read_text(encoding='utf-8')
    assert 'href="styles.css"' in html and 'src="app.js"' in html
    assert 'fetch("data/site.json"' in js
    assert '"scans"' not in (root / 'data/site.json').read_text(encoding='utf-8')


if __name__ == '__main__':
    validate()
    print('Public bundle and repository-relative paths valid')

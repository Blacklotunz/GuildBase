"""Explicit Wrangler target selection; local checks never provision cloud resources."""
import argparse
import ast
import json
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import urlparse
from uuid import UUID

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / 'backend/wrangler.toml'
ZERO = '00000000-0000-0000-0000-000000000000'


def read_config(path):
    text = path.read_text(encoding='utf-8-sig')
    if path.suffix == '.json':
        return json.loads(text)
    # Only the simple string sections needed from existing production TOML.
    # Test profiles use JSON, supported by Wrangler without extra dependencies.
    data = {'vars': {}, 'd1_databases': []}
    section = data
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith('['):
            if line == '[vars]':
                section = data['vars']
            elif line == '[[d1_databases]]':
                section = {}
                data['d1_databases'].append(section)
            else:
                section = {}
            continue
        match = re.fullmatch(r"([A-Za-z_][A-Za-z_0-9]*)\s*=\s*(\"[^\"\r\n]*\"|'[^'\r\n]*')\s*(?:#.*)?", line)
        if match:
            section[match[1]] = ast.literal_eval(match[2])
    return data


def production_reference(required=False):
    """Trusted local reference; never invoke Wrangler to discover production identity."""
    try:
        data = read_config(DEFAULT)
        bindings = [d for d in data['d1_databases'] if d.get('binding') == 'DB']
        if (len(bindings) != 1 or not data.get('name') or not bindings[0].get('database_name')
                or not re.fullmatch(r'[a-fA-F0-9]{32}', data.get('account_id', ''))
                or data.get('vars', {}).get('GUILDBASE_ENV') == 'test'
                or not UUID(bindings[0]['database_id']).int):
            raise ValueError()
        return data
    except Exception:
        if required:
            raise SystemExit('Production D1 identity cannot be established from the default config. '
                             'Remote test operations refused; local preparation and Telegram --validate-only remain available.') from None
        return {}


def target(value=DEFAULT):
    path = Path(value)
    path = (path if path.is_absolute() else ROOT / path).resolve()
    if not path.is_file():
        raise SystemExit('Selected Wrangler config is missing. No fallback to production.')
    try:
        data = read_config(path)
        bindings = [d for d in data['d1_databases'] if d.get('binding') == 'DB']
        if len(bindings) != 1 or not data.get('name') or not bindings[0].get('database_name'):
            raise ValueError()
    except Exception:
        raise SystemExit('Selected config is invalid or has no unique DB binding. No fallback.') from None
    db = bindings[0]
    variables = data.get('vars', {})
    if any(k in variables for k in ('TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'BLIZZARD_CLIENT_SECRET', 'BNET_TOKEN_KEY')):
        raise SystemExit('Credentials/destination IDs must be Worker secrets, not config variables.')
    isolated = variables.get('GUILDBASE_ENV') == 'test'
    if path != DEFAULT.resolve() and not isolated:
        raise SystemExit('A non-default config must explicitly declare GUILDBASE_ENV=test. No fallback.')
    if isolated:
        if data.get('env'):
            raise SystemExit('Test targets must use a complete standalone config, not named environments.')
        production = production_reference()
        old_ids = {d.get('database_id') for d in production.get('d1_databases', [])}
        old_names = {d.get('database_name') for d in production.get('d1_databases', [])}
        app = urlparse(variables.get('APP_URL', ''))
        if (not re.fullmatch(r'[a-fA-F0-9]{32}', data.get('account_id', ''))
                or (production.get('account_id') and data['account_id'] != production['account_id'])
                or data['name'] in ('guildbase-api', production.get('name')) or db.get('database_name') in old_names | {'guildbase'}
                or db.get('database_id') in old_ids or app.scheme != 'https' or app.path != '/app/'
                or app.hostname != data['name'] + '.personal-migration.workers.dev' or app.query or app.fragment
                or app.username or app.password):
            raise SystemExit('Test config is not isolated from production, or test APP_URL is invalid. No fallback.')
        if variables.get('TELEGRAM_CHAT_TYPE') != 'channel' or variables.get('TELEGRAM_ENABLED') not in ('false', 'true'):
            raise SystemExit('Test channel configuration is incomplete.')
    return {'path': path, 'data': data, 'db': db, 'isolated': isolated}


def provisioned(selected):
    identifier = selected['db'].get('database_id', '')
    try:
        identity = UUID(identifier)
        if not identity.int:
            raise ValueError()
    except (ValueError, TypeError, AttributeError):
        raise SystemExit('Selected target is not provisioned. Use configure --validate-only; remote resources require approval first.') from None
    if selected['isolated']:
        production = production_reference(required=True)
        reference = next(d for d in production['d1_databases'] if d.get('binding') == 'DB')
        if identity == UUID(reference['database_id']):
            raise SystemExit('Test database UUID matches production. Remote operation refused.')
        if selected['data'].get('account_id') != production['account_id']:
            raise SystemExit('Test account differs from production reference. Remote operation refused.')


def run(selected, args, data=None):
    if args and (args[0] in ('secret', 'deploy') or '--remote' in args):
        selected = target(selected['path'])
        provisioned(selected)
    npx = Path(shutil.which('npx.cmd') or shutil.which('npx') or 'npx')
    cli = npx.parent / 'node_modules/npm/bin/npx-cli.js'
    command = ['node', str(cli)] if cli.exists() else [str(npx)]
    result = subprocess.run(command + ['--yes', 'wrangler@4'] + args + ['--config', str(selected['path'])],
                            input=data, text=True, encoding='utf-8', capture_output=True, cwd=ROOT)
    if result.returncode:
        raise SystemExit('Selected-target Wrangler operation failed; private output suppressed. No fallback.')
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', required=True)
    parser.add_argument('action', choices=['show', 'migrate', 'deploy'])
    parser.add_argument('--remote', action='store_true', help='Remote migration; requires separate owner approval')
    args = parser.parse_args()
    selected = target(args.config)
    data = selected['data']
    print(json.dumps({'config': str(selected['path']), 'worker': data['name'], 'database': selected['db']['database_name'],
                      'app': data.get('vars', {}).get('APP_URL'), 'isolated': selected['isolated'],
                      'telegram_enabled': data.get('vars', {}).get('TELEGRAM_ENABLED')}))
    if args.action == 'show':
        return
    if args.action == 'deploy' or args.remote:
        provisioned(selected)
    if args.action == 'migrate':
        command = ['d1', 'migrations', 'apply', 'DB']
        command += ['--remote'] if args.remote else ['--local', '--persist-to', str(ROOT / 'artifacts/telegram-test/d1')]
    else:
        command = ['deploy']
    run(selected, command)
    print('Selected-target operation completed. No other config was used.')


if __name__ == '__main__':
    main()

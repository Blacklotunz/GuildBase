"""Personal operator tool. No public admin endpoint, credentials or message bodies in output."""
import argparse
import getpass
import json
import re
import shutil
import subprocess
import uuid
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'backend/wrangler.toml'


def wrangler(args, data=None):
    npx = Path(shutil.which('npx.cmd') or shutil.which('npx') or 'npx')
    cli = npx.parent / 'node_modules/npm/bin/npx-cli.js'
    command = ['node', str(cli)] if cli.exists() else [str(npx)]
    result = subprocess.run(command + ['--yes', 'wrangler@4'] + args + ['--config', str(CONFIG)],
                            input=data, text=True, encoding='utf-8', capture_output=True, cwd=ROOT)
    if result.returncode:
        raise SystemExit('Wrangler failed; private output suppressed. Check personal Cloudflare login/configuration.')
    return result.stdout


def query(sql):
    data = json.loads(wrangler(['d1', 'execute', 'guildbase', '--remote', '--json', '--command', sql]))
    return [row for result in data for row in result.get('results', [])]


def telegram(token, method, body):
    try:
        request = urllib.request.Request('https://api.telegram.org/bot' + token + '/' + method,
                                         data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
        with urllib.request.urlopen(request, timeout=10) as response:
            result = json.load(response)
        if not result.get('ok'):
            raise ValueError()
        return result['result']
    except Exception:
        raise SystemExit('Telegram validation failed. No URL, token or upstream response printed.') from None


def discover():
    token = getpass.getpass('Telegram bot token (hidden): ').strip()
    if not re.fullmatch(r'\d+:[A-Za-z0-9_-]{20,}', token):
        raise SystemExit('Invalid token.')
    chats = {}
    for update in telegram(token, 'getUpdates', {'timeout': 0, 'limit': 100}):
        for key in ('message', 'my_chat_member'):
            chat = update.get(key, {}).get('chat', {})
            if chat.get('type') in ('group', 'supergroup'):
                chats[str(chat['id'])] = chat['type']
    print(json.dumps(chats, indent=2))
    print('Only IDs/types shown; no message text or credentials. Verify the intended isolated chat before configuring.')
    if not chats:
        print('Add the bot to the test group and send /start@YourBot there, then retry. An existing webhook must be removed privately first.')


def configure():
    token = getpass.getpass('Telegram bot token (hidden): ').strip()
    chat_id = getpass.getpass('Exact private test/guild chat ID (hidden): ').strip()
    kind = input('Chat type (group/supergroup): ').strip()
    if not re.fullmatch(r'\d+:[A-Za-z0-9_-]{20,}', token) or not re.fullmatch(r'-\d+', chat_id) or kind not in ('group', 'supergroup'):
        raise SystemExit('Invalid token, negative chat ID or supported chat type. Nothing uploaded.')

    def api(method, body):
        return telegram(token, method, body)

    bot = api('getMe', {})
    chat = api('getChat', {'chat_id': chat_id})
    member = api('getChatMember', {'chat_id': chat_id, 'user_id': bot['id']})
    status = member.get('status')
    allowed = status in ('member', 'administrator', 'creator', 'restricted')
    allowed &= not (status == 'restricted' and not member.get('can_send_messages'))
    allowed &= not (status == 'member' and chat.get('permissions', {}).get('can_send_messages') is False)
    if str(chat.get('id')) != chat_id or chat.get('type') != kind or not allowed:
        raise SystemExit('Exact destination/type or bot send permission does not match. Nothing uploaded.')
    wrangler(['secret', 'bulk'], json.dumps({'TELEGRAM_BOT_TOKEN': token, 'TELEGRAM_CHAT_ID': chat_id}))
    print('Validated secrets uploaded. No message sent. Integration remains disabled until TELEGRAM_ENABLED=true is deployed.')
    print('Set TELEGRAM_CHAT_TYPE to the validated type in backend/wrangler.toml before enabling.')


def recover(args):
    if not args.confirm_reviewed:
        raise SystemExit('Review the real chat and delivery state first, then pass --confirm-reviewed. See docs/v1.1-release.md.')
    if not re.fullmatch(r'[a-f0-9-]{32,36}', args.proposal):
        raise SystemExit('Invalid stable proposal ID.')
    if args.action == 'attach' and (not args.message or args.message < 1):
        raise SystemExit('attach requires the original message ID with --message.')
    lease = uuid.uuid4().hex
    gate = f"EXISTS(SELECT 1 FROM telegram_control WHERE id=1 AND lease_token='{lease}' AND lease_until>CAST(strftime('%s','now') AS INTEGER)*1000)"
    acquired = query(f"UPDATE telegram_control SET lease_token='{lease}',lease_until=CAST(strftime('%s','now') AS INTEGER)*1000+120000 WHERE id=1 AND lease_until<CAST(strftime('%s','now') AS INTEGER)*1000 RETURNING id;")
    if not acquired:
        raise SystemExit('A delivery is running. Wait two minutes, review the chat again and retry.')
    try:
        jobs = query(f"SELECT state,message_id,chat_id,bot_id,last_error FROM telegram_outbox WHERE proposal_id='{args.proposal}';")
        if not jobs:
            raise SystemExit('No retained notification for this proposal.')
        job = jobs[0]
        if job['state'] == 'sending':
            raise SystemExit('Interrupted delivery must first be classified by the scheduled drain. Retry after a minute.')
        if args.action == 'retry' and not job['message_id'] and job['state'] == 'ambiguous':
            raise SystemExit('Unknown send outcome: attach the existing message, suppress, or explicitly recreate only after confirming absence.')
        fields = "state='pending',next_at=0,attempts=0,last_error=NULL"
        if args.action == 'attach':
            if not job['chat_id'] or not job['bot_id']:
                raise SystemExit('No original destination/bot recorded; cannot safely attach.')
            fields += f",message_id={args.message}"
        elif args.action == 'recreate':
            fields += ',message_id=NULL,chat_id=NULL,bot_id=NULL'
        elif args.action == 'suppress':
            fields = "state='suppressed',last_error='owner_suppressed'"
        query(f"UPDATE telegram_outbox SET {fields} WHERE proposal_id='{args.proposal}' AND {gate}; UPDATE telegram_control SET paused=0,config_hash=NULL,next_at=0 WHERE id=1 AND {gate};")
        print('Recovery saved. Next enabled scheduled drain renders the latest committed reservations.')
    finally:
        query(f"UPDATE telegram_control SET lease_token=NULL,lease_until=0 WHERE id=1 AND lease_token='{lease}';")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('configure')
    sub.add_parser('discover')
    sub.add_parser('status')
    recovery = sub.add_parser('recover')
    recovery.add_argument('proposal')
    recovery.add_argument('action', choices=['attach', 'retry', 'recreate', 'suppress'])
    recovery.add_argument('--message', type=int)
    recovery.add_argument('--confirm-reviewed', action='store_true')
    args = parser.parse_args()
    if not CONFIG.exists():
        raise SystemExit('Personal backend/wrangler.toml is missing.')
    if args.command == 'configure':
        configure()
    elif args.command == 'discover':
        discover()
    elif args.command == 'status':
        print(json.dumps(query('SELECT proposal_id,version,delivered_version,state,attempts,message_id,last_error,updated_at FROM telegram_outbox ORDER BY updated_at DESC LIMIT 50; SELECT paused,lease_until,next_at FROM telegram_control;'), indent=2))
    else:
        recover(args)


if __name__ == '__main__':
    main()

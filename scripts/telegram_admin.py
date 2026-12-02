"""Personal operator tool. No public admin endpoint, credentials or message bodies in output."""
import argparse
import getpass
import json
import re
import uuid
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
try:
    from wrangler_target import target, provisioned, run
except ModuleNotFoundError:
    from scripts.wrangler_target import target, provisioned, run
CONFIG = ROOT / 'backend/wrangler.toml'
DB_NOW = "(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))"
BINDING_CONFLICTS = """SELECT bot_id,chat_id,message_id,COUNT(*) AS binding_count,
 group_concat(proposal_id) AS proposal_ids FROM telegram_outbox
 WHERE bot_id IS NOT NULL AND chat_id IS NOT NULL AND message_id IS NOT NULL
 GROUP BY bot_id,chat_id,message_id HAVING COUNT(*)>1 ORDER BY bot_id,chat_id,message_id;"""


def wrangler(args, data=None):
    return run(target(CONFIG), args, data)


def query(sql):
    data = json.loads(wrangler(['d1', 'execute', 'DB', '--remote', '--json', '--command', sql]))
    return [row for result in data for row in result.get('results', [])]


def check_bindings():
    conflicts = query(BINDING_CONFLICTS)
    print(json.dumps({'conflicting_bindings': conflicts}, indent=2))
    if conflicts:
        raise SystemExit('Conflicting bindings found. No data changed. Review the original announcements before resolving records or applying migration 0006.')
    print('No conflicting complete message bindings found. Migration 0006 still enforces uniqueness atomically.')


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
    for update in telegram(token, 'getUpdates', {'timeout': 0, 'limit': 100, 'allowed_updates': ['message', 'channel_post', 'edited_channel_post', 'my_chat_member']}):
        for key in ('message', 'channel_post', 'edited_channel_post', 'my_chat_member'):
            chat = update.get(key, {}).get('chat', {})
            if chat.get('type') in ('group', 'supergroup', 'channel') and type(chat.get('id')) is int and chat['id'] < 0:
                chats[str(chat['id'])] = chat['type']
    print(json.dumps(chats, indent=2))
    print('Only IDs/types shown; no message text or credentials. Verify the intended isolated chat before configuring.')
    if not chats:
        print('Add the bot to the isolated group/channel; send /start@YourBot in a group or publish an owner-authored test channel post, then retry. Existing webhooks must be handled privately first.')


def configure(validate_only=False):
    selected = target(CONFIG)
    variables = selected['data'].get('vars', {})
    if not validate_only:
        provisioned(selected)
    print('Selected Worker: ' + selected['data']['name'] + '; D1: ' + selected['db']['database_name'])
    token = getpass.getpass('Telegram bot token (hidden): ').strip()
    chat_id = getpass.getpass('Exact numeric test/guild destination ID (hidden): ').strip()
    kind = input('Destination type (group/supergroup/channel): ').strip()
    if not re.fullmatch(r'\d+:[A-Za-z0-9_-]{20,}', token) or not re.fullmatch(r'-\d+', chat_id) or kind not in ('group', 'supergroup', 'channel'):
        raise SystemExit('Invalid token, negative chat ID or supported chat type. Nothing uploaded.')
    if kind != variables.get('TELEGRAM_CHAT_TYPE'):
        raise SystemExit('Entered type differs from selected config. Nothing uploaded.')

    def api(method, body):
        return telegram(token, method, body)

    bot = api('getMe', {})
    chat = api('getChat', {'chat_id': chat_id})
    member = api('getChatMember', {'chat_id': chat_id, 'user_id': bot['id']})
    status = member.get('status')
    identity = (type(bot.get('id')) is int and bot['id'] > 0 and bot.get('is_bot') is True
                and member.get('user', {}).get('id') == bot['id'] and member.get('user', {}).get('is_bot') is True)
    if kind == 'channel':
        # Editing other administrators' posts is deliberately not required.
        allowed = status == 'administrator' and member.get('can_post_messages') is True
    else:
        allowed = status in ('member', 'administrator', 'creator', 'restricted')
        allowed &= not (status == 'restricted' and (not member.get('is_member') or not member.get('can_send_messages')))
        allowed &= not (status == 'member' and chat.get('permissions', {}).get('can_send_messages') is False)
    if not identity or type(chat.get('id')) is not int or chat['id'] >= 0 or str(chat['id']) != chat_id or chat.get('type') != kind or not allowed:
        raise SystemExit('Exact destination/type or bot send permission does not match. Nothing uploaded.')
    if validate_only:
        print('Telegram permissions validated. No credentials uploaded, no resources created, no message sent. Selected Telegram mode remains ' + str(variables.get('TELEGRAM_ENABLED')) + '.')
        return
    # Fail rather than let secret upload implicitly create a missing Worker.
    wrangler(['secret', 'list'])
    wrangler(['secret', 'bulk'], json.dumps({'TELEGRAM_BOT_TOKEN': token, 'TELEGRAM_CHAT_ID': chat_id}))
    print('Validated secrets uploaded. No message sent. Integration remains disabled until TELEGRAM_ENABLED=true is deployed.')
    print('Only the explicitly selected configuration was used. Telegram enablement was not changed.')


def recover(args):
    if not args.confirm_reviewed:
        raise SystemExit('Verify the actual original announcement, its proposal link, bot and chat first, then pass --confirm-reviewed. See docs/v1.1-release.md.')
    if not re.fullmatch(r'[a-f0-9-]{32,36}', args.proposal):
        raise SystemExit('Invalid stable proposal ID.')
    if args.action == 'attach' and (not args.message or args.message < 1):
        raise SystemExit('attach requires the original message ID with --message.')
    lease = uuid.uuid4().hex
    gate = f"EXISTS(SELECT 1 FROM telegram_control WHERE id=1 AND lease_token='{lease}' AND lease_until>{DB_NOW})"
    acquired = query(f"UPDATE telegram_control SET lease_token='{lease}',lease_until={DB_NOW}+120000 WHERE id=1 AND lease_until<={DB_NOW} RETURNING id;")
    if not acquired:
        raise SystemExit('A delivery is running. Wait two minutes, review the chat again and retry.')
    released = False
    try:
        jobs = query(f"SELECT version,state,message_id,chat_id,bot_id,last_error FROM telegram_outbox WHERE proposal_id='{args.proposal}';")
        if not jobs:
            raise SystemExit('No retained notification for this proposal.')
        job = jobs[0]
        if job['state'] == 'sending':
            raise SystemExit('Interrupted delivery must first be classified by the scheduled drain. Retry after a minute.')
        if args.action == 'retry' and not job['message_id'] and job['state'] == 'ambiguous':
            raise SystemExit('Unknown send outcome: attach the existing message, suppress, or explicitly recreate only after confirming absence.')
        fields = "state='pending',attempts=0,last_error=NULL"
        attachment_guard = ''
        if args.action == 'attach':
            if not job['chat_id'] or not job['bot_id']:
                raise SystemExit('No original destination/bot recorded; cannot safely attach.')
            fields += f",message_id={args.message}"
            bot = int(job['bot_id'])
            chat = "'" + job['chat_id'].replace("'", "''") + "'"
            # This guard returns a clean refusal without changing state. The
            # unique index also protects every writer, including concurrent acks.
            attachment_guard = f" AND bot_id IS {bot} AND chat_id IS {chat} AND NOT EXISTS(SELECT 1 FROM telegram_outbox other WHERE other.proposal_id<>'{args.proposal}' AND other.bot_id={bot} AND other.chat_id={chat} AND other.message_id={args.message})"
        elif args.action == 'recreate':
            fields += ',message_id=NULL,chat_id=NULL,bot_id=NULL'
        elif args.action == 'suppress':
            fields = "state='suppressed',last_error='owner_suppressed'"
        # Every write rechecks the live lease in SQL; a prior successful read is
        # not authority to write later. Compare the reviewed version/binding too.
        version = int(job['version'])
        previous_message = 'NULL' if job['message_id'] is None else str(int(job['message_id']))
        previous_state = "'" + job['state'].replace("'", "''") + "'"
        saved = query(f"UPDATE telegram_outbox SET {fields} WHERE proposal_id='{args.proposal}' AND version={version} AND state={previous_state} AND message_id IS {previous_message}{attachment_guard} AND {gate} RETURNING version,state,message_id;")
        if len(saved) != 1:
            if args.action == 'attach' and query(f"SELECT proposal_id FROM telegram_outbox WHERE proposal_id<>'{args.proposal}' AND bot_id={bot} AND chat_id={chat} AND message_id={args.message};"):
                raise SystemExit('Attachment rejected: this bot/chat/message is already associated with another proposal. Neither proposal was changed.')
            raise SystemExit('Recovery not saved: lease expired/lost or proposal changed. Review status before retrying.')
        new_message = 'NULL' if saved[0]['message_id'] is None else str(int(saved[0]['message_id']))
        new_state = "'" + saved[0]['state'].replace("'", "''") + "'"
        completed = query(f"UPDATE telegram_control SET lease_token=NULL,lease_until=0 WHERE id=1 AND {gate} AND EXISTS(SELECT 1 FROM telegram_outbox WHERE proposal_id='{args.proposal}' AND version={version} AND state={new_state} AND message_id IS {new_message}) RETURNING id;")
        if len(completed) != 1:
            raise SystemExit('Recovery incomplete after outbox update: lease expired/lost or proposal changed. Review status before retrying.')
        released = True
        print('Recovery saved. Global pause and retry deadlines are unchanged; next eligible enabled drain uses the latest reservations.')
    finally:
        if not released:
            query(f"UPDATE telegram_control SET lease_token=NULL,lease_until=0 WHERE id=1 AND {gate};")


def resume_queue(args):
    if not args.confirm_reviewed:
        raise SystemExit('Review queue diagnostics first, then pass --confirm-reviewed. No Telegram requests will be made by this command.')
    lease = uuid.uuid4().hex
    gate = f"EXISTS(SELECT 1 FROM telegram_control WHERE id=1 AND lease_token='{lease}' AND lease_until>{DB_NOW})"
    acquired = query(f"UPDATE telegram_control SET lease_token='{lease}',lease_until={DB_NOW}+120000 WHERE id=1 AND lease_until<={DB_NOW} RETURNING id;")
    if not acquired:
        raise SystemExit('A delivery is running. Wait for its lease to end and retry.')
    try:
        requested = query(f"UPDATE telegram_control SET paused=2,config_hash=NULL WHERE id=1 AND paused=1 AND {gate} RETURNING id,next_at;")
        if len(requested) != 1:
            raise SystemExit('Resume not requested: queue is not paused or the lease expired/lost. Review status.')
        print('Permission validation requested. Queue remains gated until the enabled Worker validates its configured bot/chat. Existing retry deadlines are unchanged.')
    finally:
        query(f"UPDATE telegram_control SET lease_token=NULL,lease_until=0 WHERE id=1 AND {gate};")


def main():
    global CONFIG
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', default=str(CONFIG), help='Exact Wrangler config path; missing/invalid targets never fall back')
    sub = parser.add_subparsers(dest='command', required=True)
    setup = sub.add_parser('configure')
    setup.add_argument('--validate-only', action='store_true', help='Read-only Telegram validation; no uploads, deployment or D1 changes')
    sub.add_parser('discover')
    sub.add_parser('status')
    sub.add_parser('check-bindings')
    resume = sub.add_parser('resume-queue', help='Request Worker-side permission revalidation without overriding retry deadlines')
    resume.add_argument('--confirm-reviewed', action='store_true')
    recovery = sub.add_parser('recover')
    recovery.add_argument('proposal')
    recovery.add_argument('action', choices=['attach', 'retry', 'recreate', 'suppress'])
    recovery.add_argument('--message', type=int, help='ID of the manually verified original bot announcement, not an arbitrary editable message')
    recovery.add_argument('--confirm-reviewed', action='store_true', help='Confirm the actual announcement, proposal button, bot and destination were inspected; Telegram cannot verify an arbitrary message ID')
    args = parser.parse_args()
    CONFIG = target(args.config)['path']
    if args.command == 'configure':
        configure(validate_only=args.validate_only)
    elif args.command == 'discover':
        discover()
    elif args.command == 'check-bindings':
        check_bindings()
    elif args.command == 'resume-queue':
        resume_queue(args)
    elif args.command == 'status':
        print(json.dumps(query("SELECT proposal_id,version,delivered_version,state,attempts,message_id,last_error,updated_at FROM telegram_outbox ORDER BY updated_at DESC LIMIT 50; SELECT paused,CASE paused WHEN 0 THEN 'running' WHEN 1 THEN 'paused' WHEN 2 THEN 'permission_check_pending' END AS queue_status,lease_until,next_at FROM telegram_control;"), indent=2))
    else:
        recover(args)


if __name__ == '__main__':
    main()

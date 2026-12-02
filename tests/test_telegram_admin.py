"""Isolated operator recovery and additive migration checks; never touches Cloudflare or Telegram."""
import argparse
import importlib.util
import io
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('telegram_admin', ROOT / 'scripts/telegram_admin.py')
admin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(admin)


class TelegramRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.row_factory = sqlite3.Row
        self.clock = 1_800_000_000_123
        self.db.create_function('strftime', 2, lambda fmt, _: str(self.clock // 1000) if fmt == '%s' else '00.' + str(self.clock % 1000).zfill(3))
        self.db.execute('PRAGMA foreign_keys=ON')
        for path in sorted((ROOT / 'backend/migrations').glob('*.sql')):
            self.db.executescript(path.read_text())
        self.proposal = 'a' * 32
        self.db.execute('INSERT INTO proposal_instances VALUES (?,?,?,?,?,?,?,?,?,?)',
                        (self.proposal, 'fixture-slot', '2026-12-22T20:00:00Z', 'a', 'fixture', 1, 0, 1, 'now', 'now'))
        self.db.execute("INSERT INTO telegram_outbox(proposal_id,state,chat_id,bot_id,updated_at) VALUES (?,'ambiguous','-100123',123,'now')", (self.proposal,))
        self.before_query = None

    def tearDown(self):
        self.db.close()

    def query(self, sql):
        if self.before_query:
            self.before_query(sql)
        rows = []
        for statement in sql.split(';'):
            if statement.strip():
                rows.extend(dict(row) for row in self.db.execute(statement).fetchall())
        return rows

    def replace_lease(self):
        self.clock += 120000
        self.db.execute("UPDATE telegram_control SET lease_token='new-holder',lease_until=?,paused=1,next_at=?,config_hash='new-config' WHERE lease_until<=?",
                        (self.clock + 120000, self.clock + 60000, self.clock))

    def snapshot(self):
        return self.job(), dict(self.db.execute('SELECT * FROM telegram_control').fetchone())

    def recover(self, action, **kwargs):
        args = argparse.Namespace(proposal=self.proposal, action=action, message=None, confirm_reviewed=True)
        for key, value in kwargs.items():
            setattr(args, key, value)
        with patch.object(admin, 'query', self.query), redirect_stdout(io.StringIO()):
            admin.recover(args)

    def job(self):
        return dict(self.db.execute('SELECT * FROM telegram_outbox').fetchone())

    def add_proposal(self, proposal, chat='-100123', bot=123, message=None):
        self.db.execute('INSERT INTO proposal_instances VALUES (?,?,?,?,?,?,?,?,?,?)',
                        (proposal, 'slot-' + proposal, '2026-12-22T20:00:00Z', 'a', 'fixture', 1, 0, 1, 'now', 'now'))
        self.db.execute("INSERT INTO telegram_outbox(proposal_id,state,chat_id,bot_id,message_id,updated_at) VALUES (?,'ambiguous',?,?,?,'now')",
                        (proposal, chat, bot, message))

    def test_correct_attachment_is_idempotent_and_rejects_another_proposal_binding(self):
        self.recover('attach', message=456)
        self.recover('attach', message=456)
        self.assertEqual(self.job()['message_id'], 456)
        other = 'b' * 32
        self.add_proposal(other, message=789)
        before = [dict(r) for r in self.db.execute('SELECT * FROM telegram_outbox ORDER BY proposal_id')]
        with self.assertRaisesRegex(SystemExit, 'already associated with another proposal'):
            self.recover('attach', message=789)
        self.assertEqual(before, [dict(r) for r in self.db.execute('SELECT * FROM telegram_outbox ORDER BY proposal_id')])

    def test_same_message_id_in_different_bot_or_chat_is_a_different_binding(self):
        self.add_proposal('b' * 32, chat='-100999', message=456)
        self.add_proposal('c' * 32, bot=999, message=456)
        self.recover('attach', message=456)
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM telegram_outbox WHERE message_id=456').fetchone()[0], 3)

    def test_nullable_unbound_rows_are_not_treated_as_duplicate_announcements(self):
        self.add_proposal('b' * 32)
        self.add_proposal('c' * 32)
        self.db.execute('UPDATE telegram_outbox SET bot_id=NULL,chat_id=NULL WHERE proposal_id=?', ('c' * 32,))
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM telegram_outbox WHERE message_id IS NULL').fetchone()[0], 3)
        with patch.object(admin, 'query', self.query), redirect_stdout(io.StringIO()):
            admin.check_bindings()

    def test_database_uniqueness_serializes_competing_attachments_and_preserves_loser_state(self):
        # Deliberately bypass the operator's shared lease/NOT EXISTS guard to
        # verify the final DB invariant for competing writers (including acks).
        self.add_proposal('b' * 32)
        self.db.commit()
        barrier = threading.Barrier(2)
        with tempfile.TemporaryDirectory() as directory:
            filename = str(Path(directory) / 'binding-race.sqlite')
            target = sqlite3.connect(filename)
            self.db.backup(target)
            target.close()

            def attach(proposal):
                db = sqlite3.connect(filename, timeout=5, isolation_level=None)
                try:
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM telegram_outbox WHERE message_id=456').fetchone()[0], 0)
                    barrier.wait(timeout=5)
                    try:
                        db.execute("UPDATE telegram_outbox SET message_id=456,state='pending',last_error=NULL WHERE proposal_id=?", (proposal,))
                        return 'saved'
                    except sqlite3.IntegrityError:
                        return 'conflict'
                finally:
                    db.close()

            with ThreadPoolExecutor(max_workers=2) as pool:
                self.assertEqual(sorted(pool.map(attach, [self.proposal, 'b' * 32])), ['conflict', 'saved'])
            db = sqlite3.connect(filename)
            try:
                self.assertEqual(db.execute('SELECT COUNT(*) FROM telegram_outbox WHERE message_id=456').fetchone()[0], 1)
                self.assertEqual(db.execute("SELECT COUNT(*) FROM telegram_outbox WHERE message_id IS NULL AND state='ambiguous' AND version=1 AND delivered_version=0 AND attempts=0").fetchone()[0], 1)
            finally:
                db.close()

    def test_unknown_send_requires_review_and_cannot_blind_retry(self):
        with self.assertRaises(SystemExit):
            self.recover('recreate', confirm_reviewed=False)
        with self.assertRaises(SystemExit):
            self.recover('retry')
        self.assertEqual(self.job()['state'], 'ambiguous')
        self.assertIsNone(self.db.execute('SELECT lease_token FROM telegram_control').fetchone()[0])

    def test_discovery_outputs_no_token_or_private_message_text(self):
        output = io.StringIO()
        update = [{'message': {'chat': {'id': -100123, 'type': 'supergroup'}, 'text': 'PRIVATE MESSAGE'}}]
        with patch.object(admin.getpass, 'getpass', return_value='123456:' + 'x' * 30), patch.object(admin, 'telegram', return_value=update), redirect_stdout(output):
            admin.discover()
        self.assertIn('-100123', output.getvalue())
        self.assertNotIn('PRIVATE MESSAGE', output.getvalue())
        self.assertNotIn('123456:', output.getvalue())

    def test_channel_discovery_recognizes_posts_edits_and_bot_membership_without_contents(self):
        updates = [{'channel_post': {'chat': {'id': -100501, 'type': 'channel', 'title': 'PRIVATE TITLE'}, 'text': 'PRIVATE POST'}},
                   {'edited_channel_post': {'chat': {'id': -100502, 'type': 'channel'}, 'caption': 'PRIVATE CAPTION'}},
                   {'my_chat_member': {'chat': {'id': -100503, 'type': 'channel'}, 'new_chat_member': {'user': {'id': 123}}}},
                   {'message': {'chat': {'id': -100504, 'type': 'supergroup'}, 'text': 'PRIVATE GROUP'}},
                   {'channel_post': {'chat': {'type': 'channel'}, 'text': 'MALFORMED'}},
                   {'message': {'chat': {'id': 123, 'type': 'private'}, 'text': 'PRIVATE DM'}}]
        output = io.StringIO()
        with patch.object(admin.getpass, 'getpass', return_value='123456:' + 'x' * 30), patch.object(admin, 'telegram', return_value=updates) as api, redirect_stdout(output):
            admin.discover()
        for chat in (-100501, -100502, -100503, -100504):
            self.assertIn(str(chat), output.getvalue())
        for private in ('PRIVATE TITLE', 'PRIVATE POST', 'PRIVATE CAPTION', 'PRIVATE GROUP', 'PRIVATE DM', 'MALFORMED', '123456:'):
            self.assertNotIn(private, output.getvalue())
        self.assertIn('channel_post', api.call_args.args[2]['allowed_updates'])
        self.assertIn('my_chat_member', api.call_args.args[2]['allowed_updates'])
        self.assertNotIn('chat_member', api.call_args.args[2]['allowed_updates'])

    def configure(self, kind, bot=None, chat=None, member=None, entered_id='-100123'):
        bot = bot if bot is not None else {'id': 123456, 'is_bot': True}
        chat = chat if chat is not None else {'id': -100123, 'type': kind}
        member = member if member is not None else {'status': 'administrator' if kind == 'channel' else 'member',
                  'user': {'id': 123456, 'is_bot': True}, 'can_post_messages': True, 'can_edit_messages': False}
        output = io.StringIO()
        with patch.object(admin.getpass, 'getpass', side_effect=['123456:' + 'x' * 30, entered_id]), patch('builtins.input', return_value=kind), \
             patch.object(admin, 'telegram', side_effect=lambda token, method, body: {'getMe': bot, 'getChat': chat, 'getChatMember': member}[method]), \
             patch.object(admin, 'wrangler') as upload, patch.object(admin, 'target', return_value={'path': admin.CONFIG, 'isolated': False, 'data': {'name': 'fixture-worker', 'vars': {'TELEGRAM_CHAT_TYPE': kind, 'TELEGRAM_ENABLED': 'false'}}, 'db': {'database_name': 'fixture-db', 'database_id': '11111111-1111-4111-8111-111111111111'}}), redirect_stdout(output):
            try:
                admin.configure()
            except SystemExit:
                upload.assert_not_called()
                raise
            self.assertEqual(upload.call_count, 2)
            self.assertEqual(upload.call_args.args[0], ['secret', 'bulk'])
            self.assertNotIn('123456:', output.getvalue())
            self.assertNotIn(entered_id, output.getvalue())

    def test_channel_configuration_needs_posting_not_permission_to_edit_others(self):
        for kind in ('group', 'supergroup', 'channel'):
            with self.subTest(kind=kind):
                self.configure(kind)

    def test_configuration_rejects_wrong_channel_bot_identity_membership_and_missing_post_permission(self):
        user = {'id': 123456, 'is_bot': True}
        cases = [{'chat': {'id': -999, 'type': 'channel'}}, {'chat': {'id': -100123, 'type': 'supergroup'}},
                 {'bot': {'id': 123456, 'is_bot': False}},
                 {'member': {'status': 'member', 'user': user, 'can_post_messages': True}},
                 {'member': {'status': 'administrator', 'user': user, 'can_post_messages': False, 'can_edit_messages': True}},
                 {'member': {'status': 'administrator', 'user': {'id': 999, 'is_bot': True}, 'can_post_messages': True}},
                 {'entered_id': '@not-a-numeric-channel'}, {'entered_id': '123'}]
        for case in cases:
            with self.subTest(case=case), self.assertRaises(SystemExit):
                self.configure('channel', **case)
        with self.assertRaises(SystemExit):
            self.configure('private')

    def test_attach_original_then_retry_edit_preserves_message(self):
        self.recover('attach', message=456)
        self.assertEqual(self.job()['message_id'], 456)
        self.assertEqual(self.job()['state'], 'pending')
        self.db.execute("UPDATE telegram_outbox SET state='blocked'")
        self.db.execute('UPDATE telegram_control SET paused=1')
        self.recover('retry')
        self.assertEqual(self.job()['message_id'], 456)
        self.assertEqual(self.db.execute('SELECT paused FROM telegram_control').fetchone()[0], 1)  # Proposal retry never resumes the queue.

    def test_recovery_excludes_live_delivery_and_allows_explicit_suppression(self):
        self.db.execute("UPDATE telegram_control SET lease_token='running',lease_until=CAST(strftime('%s','now') AS INTEGER)*1000+120000")
        with self.assertRaises(SystemExit):
            self.recover('recreate')
        self.assertEqual(self.job()['state'], 'ambiguous')
        self.db.execute('UPDATE telegram_control SET lease_until=0')
        self.recover('suppress')
        self.assertEqual(self.job()['state'], 'suppressed')

    def test_reviewed_recreate_drops_only_delivery_binding(self):
        self.db.execute("UPDATE telegram_outbox SET message_id=456,state='blocked'")
        self.recover('recreate')
        job = self.job()
        self.assertEqual(job['state'], 'pending')
        self.assertIsNone(job['message_id'])
        self.assertIsNone(job['chat_id'])
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM proposal_instances').fetchone()[0], 1)

    def test_every_proposal_action_preserves_global_pause_configuration_and_active_deadlines(self):
        for action in ('attach', 'retry', 'recreate', 'suppress'):
            with self.subTest(action=action):
                self.db.execute("UPDATE telegram_outbox SET state='blocked',message_id=456,next_at=?", (self.clock + 300000,))
                self.db.execute("UPDATE telegram_control SET paused=1,next_at=?,config_hash='validated-config',bot_id=123", (self.clock + 600000,))
                before = dict(self.db.execute('SELECT * FROM telegram_control').fetchone())
                self.recover(action, message=456)
                after = dict(self.db.execute('SELECT * FROM telegram_control').fetchone())
                self.assertEqual(after, before)
                self.assertEqual(self.job()['next_at'], self.clock + 300000)
                if action == 'suppress':
                    self.assertEqual(self.job()['state'], 'suppressed')

    def resume(self, reviewed=True):
        with patch.object(admin, 'query', self.query), redirect_stdout(io.StringIO()):
            admin.resume_queue(argparse.Namespace(confirm_reviewed=reviewed))

    def test_queue_resume_requests_worker_validation_without_bypassing_retry_deadline(self):
        self.db.execute("UPDATE telegram_control SET paused=1,next_at=?,config_hash='old-validation'", (self.clock + 600000,))
        before = self.job()
        with self.assertRaises(SystemExit):
            self.resume(reviewed=False)
        self.resume()
        control = dict(self.db.execute('SELECT * FROM telegram_control').fetchone())
        self.assertEqual(control['paused'], 2)
        self.assertIsNone(control['config_hash'])
        self.assertEqual(control['next_at'], self.clock + 600000)
        self.assertEqual(before, self.job())
        with self.assertRaisesRegex(SystemExit, 'Resume not requested'):
            self.resume()  # Repeating the request cannot reset its deadline.

    def test_expired_or_replaced_queue_recovery_cannot_resume_or_release_another_holder(self):
        for replacement in (False, True):
            with self.subTest(replacement=replacement):
                self.db.execute('UPDATE telegram_control SET paused=1,lease_until=0')
                saved = []
                def hook(sql):
                    if sql.startswith('UPDATE telegram_control SET paused=2'):
                        self.before_query = None
                        if replacement:
                            self.replace_lease()
                        else:
                            self.clock += 120000
                        saved.append(self.snapshot())
                self.before_query = hook
                with self.assertRaisesRegex(SystemExit, 'Resume not requested'):
                    self.resume()
                self.assertEqual(saved[0], self.snapshot())

    def test_expiry_or_replacement_before_recovery_write_is_not_reported_as_success(self):
        for replacement in (False, True):
            with self.subTest(replacement=replacement):
                # Reset only the fixture lease between the two independent attempts.
                self.db.execute('UPDATE telegram_control SET lease_until=0')
                saved = []

                def hook(sql):
                    if sql.startswith('UPDATE telegram_outbox SET'):
                        self.before_query = None
                        if replacement:
                            self.replace_lease()
                        else:
                            self.clock += 120000
                        saved.append(self.snapshot())

                self.before_query = hook
                output = io.StringIO()
                args = argparse.Namespace(proposal=self.proposal, action='attach', message=456, confirm_reviewed=True)
                with patch.object(admin, 'query', self.query), redirect_stdout(output):
                    with self.assertRaisesRegex(SystemExit, 'Recovery not saved'):
                        admin.recover(args)
                self.assertEqual(self.snapshot(), saved[0])
                self.assertNotIn('Recovery saved.', output.getvalue())

    def test_recovery_does_not_apply_reviewed_binding_to_newer_proposal_version(self):
        def hook(sql):
            if sql.startswith('UPDATE telegram_outbox SET'):
                self.before_query = None
                self.db.execute("UPDATE telegram_outbox SET version=version+1,last_error='new-proposal' WHERE proposal_id=?", (self.proposal,))
        self.before_query = hook
        with self.assertRaisesRegex(SystemExit, 'Recovery not saved'):
            self.recover('attach', message=456)
        self.assertEqual(self.job()['version'], 2)
        self.assertIsNone(self.job()['message_id'])
        self.assertEqual(self.job()['last_error'], 'new-proposal')

    def test_lost_lease_between_recovery_writes_cannot_resume_or_release_new_holder(self):
        saved = []
        def hook(sql):
            if sql.startswith('UPDATE telegram_control SET lease_token=NULL') and 'EXISTS(SELECT 1 FROM telegram_outbox' in sql:
                self.before_query = None
                self.replace_lease()
                saved.append(self.snapshot())
        self.before_query = hook
        with self.assertRaisesRegex(SystemExit, 'Recovery incomplete after outbox update'):
            self.recover('attach', message=456)
        self.assertEqual(self.snapshot(), saved[0])
        self.assertEqual(self.job()['message_id'], 456)  # Saved while original lease was still valid.

    def test_version_change_between_recovery_writes_prevents_queue_reset(self):
        self.db.execute('UPDATE telegram_control SET paused=1,next_at=999')
        def hook(sql):
            if sql.startswith('UPDATE telegram_control SET lease_token=NULL') and 'EXISTS(SELECT 1 FROM telegram_outbox' in sql:
                self.before_query = None
                self.db.execute('UPDATE telegram_outbox SET version=version+1')
        self.before_query = hook
        with self.assertRaisesRegex(SystemExit, 'Recovery incomplete'):
            self.recover('attach', message=456)
        control = dict(self.db.execute('SELECT * FROM telegram_control').fetchone())
        self.assertEqual(control['paused'], 1)
        self.assertEqual(control['next_at'], 999)

    def test_expired_recovery_cannot_release_lease_after_successful_persistence(self):
        saved = []
        def hook(sql):
            if sql.startswith('UPDATE telegram_control SET lease_token=NULL'):
                self.before_query = None
                self.clock += 120000
                saved.append(self.snapshot())
        self.before_query = hook
        with self.assertRaisesRegex(SystemExit, 'Recovery incomplete'):
            self.recover('attach', message=456)
        self.assertEqual(self.snapshot(), saved[0])
        self.assertIsNotNone(saved[0][1]['lease_token'])

    def test_additive_migration_backfills_ids_without_changing_bookings(self):
        db = sqlite3.connect(':memory:')
        try:
            for path in sorted((ROOT / 'backend/migrations').glob('000[1-4]*.sql')):
                db.executescript(path.read_text())
            db.execute("INSERT INTO participants VALUES ('fixture','Fixture','hash','now')")
            db.execute("INSERT INTO participant_characters VALUES ('fixture','1')")
            db.execute("INSERT INTO groups VALUES ('fixture-slot','2026-12-22T20:00:00Z','a','fixture',1,0,'now')")
            db.execute("INSERT INTO reservations VALUES ('fixture-slot','fixture','1',1,1,'now')")
            before = db.execute('SELECT * FROM reservations').fetchall()
            db.executescript((ROOT / 'backend/migrations/0005_telegram.sql').read_text())
            self.assertEqual(before, db.execute('SELECT * FROM reservations').fetchall())
            self.assertEqual(len(db.execute('SELECT id FROM proposal_instances').fetchone()[0]), 32)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM telegram_outbox').fetchone()[0], 0)
        finally:
            db.close()


class TelegramBindingMigrationTests(unittest.TestCase):
    def legacy_database(self):
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        for path in sorted((ROOT / 'backend/migrations').glob('000[1-5]*.sql')):
            db.executescript(path.read_text())
        db.execute("INSERT INTO participants VALUES ('fixture','Fixture','hash','now')")
        db.execute("INSERT INTO participant_characters VALUES ('fixture','1')")
        db.execute("INSERT INTO groups VALUES ('fixture-slot','2026-12-22T20:00:00Z','a','fixture',1,0,'now')")
        db.execute("INSERT INTO reservations VALUES ('fixture-slot','fixture','1',1,1,'now')")
        for char in 'ab':
            db.execute('INSERT INTO proposal_instances VALUES (?,?,?,?,?,?,?,?,?,?)',
                       (char * 32, 'slot-' + char, '2026-12-22T20:00:00Z', 'a', 'fixture', 1, 0, 1, 'now', 'now'))
            db.execute("INSERT INTO telegram_outbox(proposal_id,state,chat_id,bot_id,updated_at) VALUES (?,'ambiguous','-100123',123,'now')", (char * 32,))
        return db

    def apply(self, db):
        db.executescript((ROOT / 'backend/migrations/0006_telegram_message_bindings.sql').read_text())

    def snapshot(self, db):
        return {name: [tuple(r) for r in db.execute('SELECT * FROM ' + name)]
                for name in ['participants', 'participant_characters', 'groups', 'reservations', 'proposal_instances', 'telegram_outbox']}

    def test_additive_migration_preserves_existing_bookings_proposals_and_nullable_bindings(self):
        db = self.legacy_database()
        try:
            db.execute("UPDATE telegram_outbox SET message_id=456 WHERE proposal_id=?", ('a' * 32,))
            db.execute('UPDATE telegram_outbox SET bot_id=NULL,chat_id=NULL WHERE proposal_id=?', ('b' * 32,))
            before = self.snapshot(db)
            self.apply(db)
            self.assertEqual(before, self.snapshot(db))
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("UPDATE telegram_outbox SET bot_id=123,chat_id='-100123',message_id=456,state='pending' WHERE proposal_id=?", ('b' * 32,))
            self.assertEqual(before, self.snapshot(db))
        finally:
            db.close()

    def test_conflicts_are_reported_and_abort_migration_without_reassigning_records(self):
        db = self.legacy_database()
        try:
            db.execute('UPDATE telegram_outbox SET message_id=456')
            before = self.snapshot(db)
            output = io.StringIO()
            with patch.object(admin, 'query', lambda sql: [dict(r) for r in db.execute(sql)]), redirect_stdout(output):
                with self.assertRaisesRegex(SystemExit, 'Conflicting bindings found'):
                    admin.check_bindings()
            report = output.getvalue()
            self.assertIn('"binding_count": 2', report)
            self.assertIn('a' * 32, report)
            self.assertIn('b' * 32, report)
            with self.assertRaises(sqlite3.IntegrityError):
                self.apply(db)
            self.assertEqual(before, self.snapshot(db))
            self.assertIsNone(db.execute("SELECT 1 FROM sqlite_master WHERE name='telegram_message_binding'").fetchone())
        finally:
            db.close()


if __name__ == '__main__':
    unittest.main()

"""Isolated operator recovery and additive migration checks; never touches Cloudflare or Telegram."""
import argparse
import importlib.util
import io
import sqlite3
import unittest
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
        self.db.execute('PRAGMA foreign_keys=ON')
        for path in sorted((ROOT / 'backend/migrations').glob('*.sql')):
            self.db.executescript(path.read_text())
        self.proposal = 'a' * 32
        self.db.execute('INSERT INTO proposal_instances VALUES (?,?,?,?,?,?,?,?,?,?)',
                        (self.proposal, 'fixture-slot', '2026-12-22T20:00:00Z', 'a', 'fixture', 1, 0, 1, 'now', 'now'))
        self.db.execute("INSERT INTO telegram_outbox(proposal_id,state,chat_id,bot_id,updated_at) VALUES (?,'ambiguous','-100123',123,'now')", (self.proposal,))

    def tearDown(self):
        self.db.close()

    def query(self, sql):
        rows = []
        for statement in sql.split(';'):
            if statement.strip():
                rows.extend(dict(row) for row in self.db.execute(statement).fetchall())
        return rows

    def recover(self, action, **kwargs):
        args = argparse.Namespace(proposal=self.proposal, action=action, message=None, confirm_reviewed=True)
        for key, value in kwargs.items():
            setattr(args, key, value)
        with patch.object(admin, 'query', self.query), redirect_stdout(io.StringIO()):
            admin.recover(args)

    def job(self):
        return dict(self.db.execute('SELECT * FROM telegram_outbox').fetchone())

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

    def test_attach_original_then_retry_edit_preserves_message(self):
        self.recover('attach', message=456)
        self.assertEqual(self.job()['message_id'], 456)
        self.assertEqual(self.job()['state'], 'pending')
        self.db.execute("UPDATE telegram_outbox SET state='blocked'")
        self.db.execute('UPDATE telegram_control SET paused=1')
        self.recover('retry')
        self.assertEqual(self.job()['message_id'], 456)
        self.assertEqual(self.db.execute('SELECT paused FROM telegram_control').fetchone()[0], 0)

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


if __name__ == '__main__':
    unittest.main()

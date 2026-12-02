"""Target-selection regressions; no remote calls or real credentials."""
import copy
import io
import json
import runpy
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch
from scripts import wrangler_target as targets


class TargetTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.production = self.root / 'production.json'
        self.production.write_text(json.dumps({'name': 'guildbase-api', 'account_id': 'a' * 32,
            'd1_databases': [{'binding': 'DB', 'database_name': 'guildbase', 'database_id': '22222222-2222-4222-8222-222222222222'}]}))
        self.config = json.loads((targets.ROOT / 'backend/wrangler.telegram-test.example.json').read_text())
        self.config['account_id'] = 'a' * 32
        self.path = self.root / 'test.json'
        self.path.write_text(json.dumps(self.config))
        self.default = patch.object(targets, 'DEFAULT', self.production)
        self.default.start()

    def tearDown(self):
        self.default.stop()
        self.directory.cleanup()

    def test_missing_or_malformed_explicit_target_never_falls_back(self):
        with self.assertRaisesRegex(SystemExit, 'No fallback'):
            targets.target(self.root / 'missing.json')
        self.path.write_text('{broken')
        with self.assertRaisesRegex(SystemExit, 'No fallback'):
            targets.target(self.path)

    def test_test_target_requires_separate_worker_database_account_and_test_app(self):
        for field in ('worker', 'database_name', 'database_id', 'account', 'app', 'environment', 'secret'):
            data = copy.deepcopy(self.config)
            if field == 'worker': data['name'] = 'guildbase-api'
            if field == 'database_name': data['d1_databases'][0]['database_name'] = 'guildbase'
            if field == 'database_id': data['d1_databases'][0]['database_id'] = '22222222-2222-4222-8222-222222222222'
            if field == 'account': data['account_id'] = 'b' * 32
            if field == 'app': data['vars']['APP_URL'] = 'https://guildbase-api.personal-migration.workers.dev/app/'
            if field == 'environment': del data['vars']['GUILDBASE_ENV']
            if field == 'secret': data['vars']['TELEGRAM_CHAT_ID'] = 'synthetic-private-value'
            self.path.write_text(json.dumps(data))
            with self.subTest(field=field), self.assertRaises(SystemExit):
                targets.target(self.path)

    def test_unallocated_target_supports_local_preparation_but_refuses_remote_operations(self):
        selected = targets.target(self.path)
        self.assertTrue(selected['isolated'])
        self.assertEqual(selected['data']['vars']['TELEGRAM_ENABLED'], 'false')
        with self.assertRaisesRegex(SystemExit, 'not provisioned'):
            targets.provisioned(selected)

    def test_every_wranger_operation_receives_exact_selected_config(self):
        self.config['d1_databases'][0]['database_id'] = '11111111-1111-4111-8111-111111111111'
        self.path.write_text(json.dumps(self.config))
        selected = targets.target(self.path)
        for command in (['secret', 'bulk'], ['d1', 'migrations', 'apply', 'DB', '--local'], ['deploy']):
            with patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, stdout='ok')) as run:
                self.assertEqual(targets.run(selected, command), 'ok')
                args = run.call_args.args[0]
                self.assertEqual(args[-2:], ['--config', str(self.path.resolve())])
                self.assertEqual(args.count('--config'), 1)

    def test_unallocated_target_never_invokes_remote_wranger_or_uploads(self):
        selected = targets.target(self.path)
        for command in (['secret', 'bulk'], ['deploy'], ['d1', 'execute', 'DB', '--remote']):
            with patch.object(subprocess, 'run') as remote, self.assertRaisesRegex(SystemExit, 'not provisioned'):
                targets.run(selected, command)
            remote.assert_not_called()

    def test_telegram_validate_only_does_not_upload_or_provision_anything(self):
        from scripts import telegram_admin as admin
        self.production.unlink()
        api = {'getMe': {'id': 123456, 'is_bot': True}, 'getChat': {'id': -100123, 'type': 'channel'},
               'getChatMember': {'status': 'administrator', 'can_post_messages': True, 'can_edit_messages': False,
                                  'user': {'id': 123456, 'is_bot': True}}}
        output = io.StringIO()
        with patch.object(admin, 'CONFIG', self.path), patch.object(admin.getpass, 'getpass', side_effect=['123456:' + 'x' * 30, '-100123']), \
             patch('builtins.input', return_value='channel'), patch.object(admin, 'telegram', side_effect=lambda token, method, body: api[method]), \
             patch.object(admin, 'wrangler') as remote, redirect_stdout(output):
            admin.configure(validate_only=True)
        remote.assert_not_called()
        self.assertIn('No credentials uploaded', output.getvalue())
        self.assertNotIn('-100123', output.getvalue())
        self.assertNotIn('123456:', output.getvalue())

    def test_missing_production_reference_blocks_remote_even_with_renamed_production_uuid(self):
        self.config['d1_databases'][0]['database_id'] = '22222222-2222-4222-8222-222222222222'
        self.path.write_text(json.dumps(self.config))
        self.production.unlink()
        selected = targets.target(self.path)
        for command in (['d1', 'migrations', 'apply', 'DB', '--remote'], ['deploy'], ['secret', 'bulk']):
            with self.subTest(command=command), patch.object(subprocess, 'run') as remote:
                with self.assertRaisesRegex(SystemExit, 'Production D1 identity cannot be established'):
                    targets.run(selected, command)
                remote.assert_not_called()
        for action in (['migrate', '--remote'], ['deploy']):
            with patch.object(sys, 'argv', ['wrangler_target.py', '--config', str(self.path)] + action), \
                 patch.object(subprocess, 'run') as remote, redirect_stdout(io.StringIO()):
                with self.assertRaisesRegex(SystemExit, 'Production D1 identity cannot be established'):
                    targets.main()
                remote.assert_not_called()

    def test_remote_execution_rechecks_production_reference(self):
        self.config['d1_databases'][0]['database_id'] = '11111111-1111-4111-8111-111111111111'
        self.path.write_text(json.dumps(self.config))
        selected = targets.target(self.path)
        original = self.production.read_text()
        for content in (None, '{broken', '{}', original.replace('22222222-2222-4222-8222-222222222222', targets.ZERO)):
            if content is None:
                self.production.unlink()
            else:
                self.production.write_text(content)
            with self.subTest(content=content), patch.object(subprocess, 'run') as remote:
                with self.assertRaisesRegex(SystemExit, 'Production D1 identity cannot be established'):
                    targets.run(selected, ['deploy'])
                remote.assert_not_called()

    def test_remote_execution_rechecks_actual_selected_file_uuid(self):
        self.config['d1_databases'][0]['database_id'] = '11111111-1111-4111-8111-111111111111'
        self.path.write_text(json.dumps(self.config))
        selected = targets.target(self.path)
        # Alternate UUID spelling also denotes the same actual database.
        self.config['d1_databases'][0]['database_id'] = '22222222222242228222222222222222'
        self.path.write_text(json.dumps(self.config))
        with patch.object(subprocess, 'run') as remote:
            with self.assertRaisesRegex(SystemExit, 'matches production'):
                targets.run(selected, ['d1', 'migrations', 'apply', 'DB', '--remote'])
            remote.assert_not_called()

    def test_local_preparation_without_production_reference(self):
        self.production.unlink()
        selected = targets.target(self.path)
        with patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, stdout='ok')) as local:
            self.assertEqual(targets.run(selected, ['d1', 'migrations', 'apply', 'DB', '--local']), 'ok')
            self.assertNotIn('--remote', local.call_args.args[0])

    def test_battlenet_secret_setup_uses_the_same_explicit_test_config(self):
        self.config['d1_databases'][0]['database_id'] = '11111111-1111-4111-8111-111111111111'
        self.path.write_text(json.dumps(self.config))
        script = targets.ROOT / 'scripts/configure_battlenet.py'
        with patch.object(sys, 'argv', [str(script), '--config', str(self.path)]), \
             patch('getpass.getpass', side_effect=['a' * 32, 'b' * 32]), \
             patch.object(subprocess, 'run', side_effect=[subprocess.CompletedProcess([], 0, stdout='[]'), subprocess.CompletedProcess([], 0, stdout='ok')]) as commands, \
             redirect_stdout(io.StringIO()):
            runpy.run_path(str(script), run_name='__main__')
        self.assertEqual(commands.call_count, 2)
        for operation in commands.call_args_list:
            self.assertEqual(operation.args[0][-2:], ['--config', str(self.path.resolve())])
            self.assertNotIn('a' * 32, operation.args[0])
            self.assertNotIn('b' * 32, operation.args[0])


if __name__ == '__main__':
    unittest.main()

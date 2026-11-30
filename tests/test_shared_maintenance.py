import contextlib
import io
import unittest
import urllib.error
from unittest.mock import patch

from scripts import shared_maintenance


class SharedMaintenanceTests(unittest.TestCase):
    def test_unconfigured_backend_skips_without_network(self):
        with patch.object(shared_maintenance.json, 'loads', return_value={'api_url': None}), patch.object(shared_maintenance.urllib.request, 'urlopen') as request, contextlib.redirect_stdout(io.StringIO()):
            shared_maintenance.main()
        request.assert_not_called()

    def test_backend_outage_does_not_block_collection(self):
        with patch.object(shared_maintenance.json, 'loads', return_value={'api_url': 'https://fixture.example'}), patch.object(shared_maintenance.urllib.request, 'urlopen', side_effect=urllib.error.URLError('fixture')), contextlib.redirect_stdout(io.StringIO()) as output:
            shared_maintenance.main()
        self.assertIn('::warning::', output.getvalue())

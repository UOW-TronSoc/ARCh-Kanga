"""Check workspace change detection without ROS, Git or a running daemon."""
import contextlib
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import workspace_state
sys.path.pop(0)


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(temp.name)
        self.source = Path('src/battery/node.cpp')
        self.source.parent.mkdir(parents=True)
        self.source.write_text('v1')
        Path('install').mkdir()
        Path('install/setup.bash').touch()
        self.state = Path('state')
        self.pending = Path('pending')
        self.listing = 'battery\tsrc/battery\t(ros.ament_cmake)\n'

    def selection(self):
        with patch('subprocess.check_output', return_value=self.listing), \
                contextlib.redirect_stdout(io.StringIO()) as output:
            workspace_state.changed(self.state, self.pending)
        return output.getvalue().strip()

    def test_snapshot(self):
        self.assertEqual(self.selection(), '*')
        self.pending.replace(self.state)
        self.assertEqual(self.selection(), '')
        self.source.write_text('v2')
        self.assertEqual(self.selection(), 'battery')
        # No successful build yet. Repeated checks still report the edit.
        self.assertEqual(self.selection(), 'battery')
        self.pending.replace(self.state)
        self.source.unlink()
        self.assertEqual(self.selection(), 'battery')

    def test_fallback(self):
        self.selection()
        self.pending.replace(self.state)
        self.listing += 'more\tsrc/new\t(ros.ament_python)\n'
        self.assertEqual(self.selection(), '*')
        self.pending.replace(self.state)
        Path('install/setup.bash').unlink()
        self.assertEqual(self.selection(), '*')

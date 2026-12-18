#!/usr/bin/env python3
"""Offline regression tests for live-only tool failure diagnostics."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

RUNNER = Path(__file__).resolve().parents[1] / 'ralphcode-one-pr-flow.py'
R = runpy.run_path(str(RUNNER))
MODULE = R['model'].__globals__
TASK = 'TASK-027'
TITLE = 'Ralph TASK-027 0123456789ab'
SID = 'ses_live00001'
OTHER_SID = 'ses_other0001'
KEY = 'first_live_tool_failure'
SYNTHETIC_MARKERS = ('fixture-cmd-private', 'fixture-text-private', 'fixture-output-private')


class TTYBuffer(io.StringIO):
    def isatty(self):
        return True


class FirstLiveFailureTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='ralph-test-live-')
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        subprocess.run(['git', 'init', '-q', '--template='], cwd=self.root, check=True)
        subprocess.run(['git','-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
                        '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',
                        'commit','--allow-empty','-qm','fixture'], cwd=self.root, check=True)
        self.file = self.root / R['REPORT']
        self.file.parent.mkdir(mode=0o700)
        self.report = {'schema': 1, 'task': TASK, 'title': TITLE,
                       'phase': 'worker', 'turns': [], 'checks': []}

    def event(self, status='error', session=SID):
        return {'type': 'tool_use', 'sessionID': session, 'part': {'tool': 'shell',
                'callID': 'fixture-cmd-private', 'state': {'status': status,
                'input': {'command': 'fixture-cmd-private'}, 'output': 'fixture-output-private',
                'error': {'message': 'Permission denied: fixture-text-private', 'code': 'EACCES',
                          'metadata': {'exitCode': 126}}}}}

    def safe(self, data):
        for marker in SYNTHETIC_MARKERS:
            self.assertNotIn(marker, data)

    def test_checkpoint_before_cli_exit_survives_empty_export_and_still_blocks(self):
        def launch(root, argv, timeout, consume):
            # Emit a failure as event 23, then keep processing the live stream.
            for _ in range(22):
                consume(json.dumps({'type': 'step_start', 'sessionID': SID}))
            consume(json.dumps(self.event()))
            early = json.loads(self.file.read_bytes())
            self.assertEqual([], early['turns'])  # final reporting has not happened
            first = early[KEY]
            self.assertEqual((1, SID, 23), (first['turn'], first['observed_session'], first['detail']['event_number']))
            self.assertEqual(['EACCES'], first['detail']['codes'])
            self.assertEqual([126], first['detail']['exit_codes'])
            self.assertEqual(0o600, self.file.stat().st_mode & 0o777)
            consume(json.dumps(self.event(status='error')))
            self.assertEqual(first, json.loads(self.file.read_bytes())[KEY])
            consume(json.dumps({'type':'step_finish', 'sessionID':SID, 'part':{'reason':'stop'}}))
            consume(json.dumps({'type':'text', 'sessionID':SID, 'part':{'text':R['LIMIT']}}))
            return 0

        with mock.patch.dict(MODULE, {'launcher':launch}), redirect_stdout(out := TTYBuffer()):
            with self.assertRaisesRegex(R['Blocked'], 'POSSIBLE_TOOL_DENIAL.*TOOL_ERROR'):
                R['model'](self.root, 'fixture-container', TITLE, TASK, ('app/example.tsx',),
                           record=self.report, live_error_hints=True)
        self.assertEqual(1, out.getvalue().count('live tool-error hints'))
        self.assertIn('permission denied wording', out.getvalue())
        saved = json.loads(self.file.read_bytes())
        self.assertTrue(saved['turns'][0]['limit_marker'])
        self.assertEqual(0, saved['turns'][0]['exit'])
        self.assertFalse(saved['turns'][0]['tool_error_allowed_verification'])
        self.safe(out.getvalue())
        self.safe(self.file.read_text())

        empty_export = {'info': {'id': SID}, 'messages': []}
        with mock.patch.dict(MODULE, {'container':lambda _: 'fixture-container',
                                      'session_rows':lambda _: [(SID, TITLE)],
                                      'read_session_export':lambda *args: empty_export}), redirect_stdout(out := io.StringIO()):
            R['inspect'](self.root, TASK, tool_errors=True)
        captured = out.getvalue()
        self.assertIn('classification=unknown', captured)
        self.assertIn('source=live-checkpoint', captured)
        self.assertIn('Saved tool errors: 0', captured)
        self.assertIn('independent evidence', captured)
        self.safe(captured)

    def test_denial_is_distinct_and_ambiguous_session_is_not_attributed(self):
        def launch(root, argv, timeout, consume):
            consume(json.dumps({'type':'step_start', 'sessionID':SID}))
            consume(json.dumps(self.event(status='denied', session=OTHER_SID)))
            consume(json.dumps({'type':'text', 'sessionID':SID, 'part':{'text':R['READY']}}))
            return 0
        with mock.patch.dict(MODULE, {'launcher':launch}), redirect_stdout(out := TTYBuffer()):
            with self.assertRaisesRegex(R['Blocked'], 'TOOL_DENIED'):
                R['model'](self.root, 'fixture-container', TITLE, TASK, ('app/example.tsx',), record=self.report)
            self.assertNotIn('live tool-error hints', out.getvalue())  # still opt-in
            self.assertIsNone(self.report[KEY]['observed_session'])
            R['show_first_live_failure'](self.report[KEY])
        self.assertIn('classification=tool-reported-denied', out.getvalue())
        self.assertIn('not captured unambiguously', out.getvalue())
        self.safe(out.getvalue())

    def test_clean_limit_unchanged_and_diagnostic_flag_rejects_non_tty(self):
        def launch(root, argv, timeout, consume):
            consume(json.dumps({'type':'step_finish', 'sessionID':SID, 'part':{'reason':'stop'}}))
            consume(json.dumps({'type':'text', 'sessionID':SID, 'part':{'text':R['LIMIT']}}))
            return 0
        with mock.patch.dict(MODULE, {'launcher':launch}), redirect_stdout(io.StringIO()):
            self.assertEqual(('limit', SID), R['model'](self.root, 'fixture-container', TITLE, TASK,
                                                      ('app/example.tsx',), record=self.report))
        self.assertNotIn(KEY, self.report)
        cli = subprocess.run([sys.executable, str(RUNNER), TASK, '--live-error-hints'], cwd=self.root,
                             stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=10)
        self.assertEqual(2, cli.returncode)
        self.assertIn('needs a local TTY', cli.stderr)


if __name__ == '__main__':
    unittest.main()

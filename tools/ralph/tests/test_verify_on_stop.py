#!/usr/bin/env python3
"""Offline real-Git fixture with synthetic model events, container and checks."""

from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch

RUNNER = Path(__file__).resolve().parents[1] / 'ralphcode-one-pr-flow.py'
R = runpy.run_path(str(RUNNER))
G = R['run'].__globals__
REAL_RUN = subprocess.run
TASK, SID = 'TASK-028', 'ses_verifyonstop1'
OLD, NEW = 'a' * 64, 'b' * 64
APP = 'app/viewer.tsx'
LEDGER = f'''# Fixture ledger

### [{TASK}] Test the guarded flow
- **Status**: pending
- **Ralph Scope**: `{APP}`
- **Verification**: `npm run typecheck && npm run lint && npm test`
- **Commit**: `fix: test the guarded flow`
'''


class VerifyOnStopTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='ralph-verify-on-stop-')
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.git('init', '-q', '-b', 'review/task-028', '--template=')
        (self.root / 'docs').mkdir()
        (self.root / 'docs/CAMPAIGN_LEDGER.md').write_text(LEDGER)
        self.source = self.root / APP
        self.source.parent.mkdir()
        self.source.write_text('export const fixture = 0;\n')
        self.git('add', '.')
        self.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
                 '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'fixture base')
        self.head = self.git('rev-parse', 'HEAD')
        self.lock = self.root / '.git/dahlcode-ralph-batch/writer.lock'
        self.actual_container = (OLD, True, 'dahlcode-online-fixture')
        self.model_calls, self.calls, self.checks = [], [], []
        self.case = 'observed'
        self.limit_first = False
        self.add_edits, self.other_edits, self.hidden, self.remain_after_stop = True, False, False, False
        self.answer, self.tty, self.drift_during_prompt, self.stage_edit = 'recover', True, False, False
        self.verify_failure, self.change_after_checks, self.stop_before_return = False, False, False

    def git(self, *args):
        return REAL_RUN(['git', '-C', str(self.root), *args], check=True, capture_output=True, text=True).stdout.strip()

    def launcher(self, root, args, timeout, consume):
        self.model_calls.append(args)
        if self.limit_first and len(self.model_calls) == 1:
            consume(json.dumps({'type':'step_finish', 'sessionID':SID, 'part':{'reason':'stop'}}))
            consume(json.dumps({'type':'text', 'sessionID':SID, 'part':{'text':R['LIMIT']}}))
            return 0
        if self.add_edits:
            self.source.write_text('export const fixture = 1;\n')
        if self.stage_edit:
            self.git('add', APP)
        if self.other_edits:
            (root / 'unexpected.txt').write_text('not authorized\n')
        if self.hidden:
            self.git('update-index','--assume-unchanged', APP)
        consume(json.dumps({'type':'step_start', 'sessionID':SID}))
        if self.stop_before_return:
            self.actual_container = (OLD, False, 'dahlcode-online-fixture')
        if self.case == 'timeout':
            raise R['WorkerTurnTimeout']('Synthetic launcher deadline')
        if self.case != 'limit':
            consume(json.dumps({'type':'tool_use','sessionID':SID,'part':{
                'tool':'shell', 'callID':'fixture-call', 'state':{
                    'status':'denied' if self.case == 'denied' else 'error', 'error':'permission wording: access denied'}}}))
            consume(json.dumps({'type':'error','sessionID':SID,'error':{'message':'synthetic terminal error'}}))
        consume(json.dumps({'type':'step_finish','sessionID':SID,'part':{'reason':'stop'}}))
        consume(json.dumps({'type':'text','sessionID':SID,'part':{'text':R['LIMIT'] if self.case == 'limit' else R['READY']}}))
        return 0 if self.case == 'limit' else 1

    def subprocess_fixture(self, args, *a, **kw):
        if args[0] == 'git':
            return REAL_RUN(args, *a, **kw)
        self.calls.append(tuple(args))
        if args[:2] == ['dahlcode', 'project-online-stop']:
            if not self.remain_after_stop:
                self.actual_container = None
            return subprocess.CompletedProcess(args, 0)
        if args[:2] == ['dahlcode', 'project-online-start']:
            self.actual_container = (NEW, True, 'dahlcode-online-fixture')
            return subprocess.CompletedProcess(args, 0)
        if args[:3] == ['podman', 'container', 'exists']:
            exists = bool(self.actual_container and args[3] == self.actual_container[0])
            return subprocess.CompletedProcess(args, 0 if exists else 1)
        if args[:5] == ['podman', 'exec', '--workdir', '/workspace', NEW]:
            self.checks.append(tuple(args[5:]))
            if self.change_after_checks:
                self.source.write_text('export const fixture = 2;\n')
            return subprocess.CompletedProcess(args, 1 if self.verify_failure else 0)
        raise AssertionError(f'unexpected external command in fixture: {args!r}')

    def answer_prompt(self, prompt):
        self.assertIn('Type "recover"', prompt)
        if self.drift_during_prompt:
            self.source.write_text('export const fixture = 2;\n')
        return self.answer

    def invoke(self, fail=None, **kwargs):
        from unittest.mock import Mock
        with patch.dict(G, dict(launcher=self.launcher, probe=lambda _root: OLD,
                                container=lambda _root: self.actual_container[0],
                                recovery_container=lambda _root: self.actual_container,
                                matching_session=lambda _ident, _title: SID,
                                another_terminal_wrapper=lambda _root: False,
                                verification_tool_preflight=lambda *a: None)), \
                patch.object(subprocess, 'run', side_effect=self.subprocess_fixture), \
                patch('builtins.input', side_effect=self.answer_prompt) as prompt, \
                patch.object(G['sys'], 'stdin', Mock(isatty=Mock(return_value=self.tty))), redirect_stdout(out := io.StringIO()):
            if fail:
                with self.assertRaisesRegex(R['Blocked'], fail):
                    R['run'](self.root, TASK, verify_on_stop=True, **kwargs)
            else:
                R['run'](self.root, TASK, verify_on_stop=True, **kwargs)
        self.assertEqual(self.head, self.git('rev-parse', 'HEAD'))
        self.assertEqual(LEDGER, (self.root/'docs/CAMPAIGN_LEDGER.md').read_text())
        return R['one_pr_receipt'](self.root), out.getvalue(), prompt

    def test_observed_exit_one_keeps_failure_but_checks_and_readies_exact_edits(self):
        report, out, prompt = self.invoke()
        prompt.assert_called_once()
        self.assertEqual(len(self.model_calls), 1)
        self.assertEqual(self.checks, [('npm','run','typecheck'),('npm','run','lint'),('npm','test')])
        self.assertEqual(report['phase'], 'verified')
        self.assertEqual(report['turns'][0]['exit'], 1)
        self.assertIn('POSSIBLE_TOOL_DENIAL', report['turns'][0]['problems'])
        self.assertEqual(report['verified_diff'], report['verify_on_stop']['diff'])
        self.assertIn('independent checks passed (3/3); review pending', out)
        self.assertFalse(self.lock.exists())

    def test_followup_stop_uses_same_session_and_never_replays_the_worker(self):
        self.limit_first = True
        report, _, _ = self.invoke()
        self.assertEqual([turn['exit'] for turn in report['turns']], [0, 1])
        args = self.model_calls[1]
        self.assertEqual(args[args.index('--session') + 1], SID)
        self.assertEqual(2, len(self.model_calls))
        self.assertEqual('verified', report['phase'])

    def test_decline_keeps_edits_and_lock_and_never_restarts(self):
        self.answer = ''
        report, _, prompt = self.invoke('Recovery not approved')
        prompt.assert_called_once()
        self.assertTrue(report['lock_retained'] and self.lock.exists())
        self.assertEqual(self.calls, [])
        self.assertEqual(self.source.read_text(), 'export const fixture = 1;\n')

    def test_definite_denial_never_offers_restart(self):
        self.case = 'denied'
        report, _, prompt = self.invoke('not eligible')
        prompt.assert_not_called()
        self.assertIn('TOOL_DENIED', report['turns'][0]['problems'])
        self.assertEqual(self.calls, [])

    def test_zero_edits_never_offer_restart(self):
        self.add_edits = False
        _, out, prompt = self.invoke('No scoped edits to verify')
        prompt.assert_not_called()
        self.assertIn('Git found 0 in-scope changed path', out)
        self.assertEqual(self.calls, [])

    def test_out_of_scope_never_restarts(self):
        self.other_edits = True
        _, _, prompt = self.invoke('out-of-scope change')
        prompt.assert_not_called()
        self.assertEqual(self.calls, [])
        self.assertTrue((self.root/'unexpected.txt').exists())

    def test_staged_changes_never_restart(self):
        self.stage_edit = True
        _, _, prompt = self.invoke('staged or out-of-scope change')
        prompt.assert_not_called()
        self.assertEqual(self.calls, [])
        self.assertEqual(self.git('diff', '--cached', '--name-only'), APP)

    def test_live_container_without_terminal_never_restarts(self):
        self.tty = False
        _, _, prompt = self.invoke('requires interactive recovery')
        prompt.assert_not_called()
        self.assertEqual(self.calls, [])

    def test_hidden_index_flags_never_restart(self):
        self.hidden = True
        _, _, prompt = self.invoke('hidden index flags')
        prompt.assert_not_called()
        self.assertEqual(self.calls, [])

    def test_prompt_time_drift_blocks_restart(self):
        self.drift_during_prompt = True
        _, _, prompt = self.invoke('changed during recovery')
        prompt.assert_called_once()
        self.assertEqual(self.calls, [])
        self.assertEqual(self.source.read_text(), 'export const fixture = 2;\n')

    def test_container_must_really_stop(self):
        self.remain_after_stop = True
        report, _, prompt = self.invoke('not confirmed removed')
        prompt.assert_called_once()
        self.assertTrue(report['lock_retained'] and self.lock.exists())
        self.assertEqual([c[1] for c in self.calls], ['project-online-stop'])

    def test_failed_independent_check_stays_stopped(self):
        self.verify_failure = True
        report, _, _ = self.invoke('returned exit 1')
        self.assertEqual(report['phase'], 'stopped')
        self.assertEqual(report['checks'], [{'program': 'npm', 'exit': 1}])
        self.assertNotIn('verified_diff', report)

    def test_launcher_timeout_classification(self):
        self.case = 'timeout'
        report, out, _ = self.invoke()
        self.assertIn('launcher timeout', out)
        self.assertEqual(report['turns'][0]['problems'], ['WORKER_TIMEOUT'])
        self.assertEqual(report['phase'], 'verified')

    def test_exhausted_budget_checks_without_another_turn(self):
        self.case = 'limit'
        report, out, _ = self.invoke(max_turns=1)
        self.assertIn('turn budget exhausted', out)
        self.assertEqual(len(self.model_calls), 1)
        self.assertEqual(report['phase'], 'verified')

    def test_late_edits_invalidate_recovered_checks(self):
        self.change_after_checks = True
        report, _, _ = self.invoke('checked diff changed')
        self.assertEqual(report['phase'], 'stopped')
        self.assertNotIn('verified_diff', report)

    def test_already_stopped_container_does_not_require_prompt(self):
        self.stop_before_return = True
        self.tty = False
        report, _, prompt = self.invoke()
        prompt.assert_not_called()
        self.assertEqual(report['phase'], 'verified')


if __name__ == '__main__':
    unittest.main()

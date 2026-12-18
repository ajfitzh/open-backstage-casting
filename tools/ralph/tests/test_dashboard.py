#!/usr/bin/env python3
"""Offline dashboard contract tests; no service, container, or launcher calls."""

from contextlib import redirect_stdout
from datetime import datetime, timezone
import fcntl
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
from subprocess import CompletedProcess, check_output
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parents[1]
D = runpy.run_path(str(TOOLS / 'ralph-dashboard.py'))
G = runpy.run_path(str(TOOLS / 'gh-toolbox/gh-ralph-pr.py'))
SHA = 'a' * 40
START = '2026-12-18T13:00:00Z'
END = '2026-12-18T13:20:15Z'
NOW = datetime(2026, 12, 18, 13, 25, 0, tzinfo=timezone.utc)
LINK = f'https://github.com/{G["REPO"]}/actions/runs/99/job/100'


def outcome(data, exit_code=0):
    return CompletedProcess([], exit_code, json.dumps(data).encode(), b'')


def pull(number=42, branch='review/task-028', repo=G['REPO']):
    return dict(state='open', number=number, draft=False, auto_merge={},
                head=dict(ref=branch, repo=dict(full_name=repo), sha=SHA),
                base=dict(ref='main', repo=dict(full_name=G['REPO'])))


class ViewTests(unittest.TestCase):
    def action(self, **changes):
        defaults = dict(prs=[], writer=False, hidden=False, changes=False, current=None,
                        verified=False, landed=False, next_task='TASK-029', ci_pass=True)
        return D['pick_action'](**(defaults | changes))[0]

    def test_green_pr_is_not_landed_and_landed_alone_is_not_ready(self):
        for checks in ('waiting', 'failing', 'passing', 'unknown'):
            self.assertIsNone(self.action(prs=[{'checks': checks}], current='TASK-028', landed=True))
        self.assertIsNone(self.action(current='TASK-028'))
        self.assertIsNone(self.action(current='TASK-028', landed=True, ci_pass=False))
        self.assertEqual(self.action(current='TASK-028', landed=True), D['Action']('TASK-029', 'start'))

    def test_verified_local_work_gets_review_not_next(self):
        self.assertEqual(self.action(current='TASK-028', changes=True, verified=True, ci_pass=False),
                         D['Action']('TASK-028', 'review'))
        for state in ({'writer': True}, {'hidden': True}, {'changes': True}, {'branch': 'topic'}, {'ci_pass': False}):
            self.assertIsNone(self.action(**state))
        argv = self.action(current='TASK-028', changes=True, verified=True).argv()
        self.assertEqual(argv[2:], ['--max-tickets', '1', '--verify-on-stop', 'TASK-028'])

    def test_queue_requires_exact_header_and_unique_ticket_rows(self):
        header = 'Ralph queue from committed ledger at aaaaaaaaaaaa (read-only):\n'
        row = '  NEXT     TASK-029  Next task\n'
        self.assertEqual(D['queue_rows'](header + row, SHA), [('NEXT', 'TASK-029', 'Next task')])
        for bad in (row, header + row * 2, header + row.replace('029', '030') + row):
            with self.assertRaises(D['Stop']):
                D['queue_rows'](bad, SHA)


    def test_terminal_go_is_explicit_and_disabled_when_not_ready(self):
        class Screen:
            def __init__(self, *keys):
                self.keys = iter(keys)

            def getmaxyx(self):
                return 24, 100

            def getch(self):
                return ord(next(self.keys))

            def __getattr__(self, name):
                return lambda *args: None

        class ImmediateRead:
            def __init__(self, *, target, daemon):
                self.start = target

        with patch.dict(D['screen_loop'].__globals__, {'threading': SimpleNamespace(Thread=ImmediateRead)}):
            action = D['Action']('TASK-029', 'start')
            ready = SimpleNamespace(refresh=lambda: D['View'](action=action))
            waiting = SimpleNamespace(refresh=lambda: D['View'](note='Waiting for required checks'))
            self.assertIsNone(D['screen_loop'](Screen('G', 'Q'), waiting, 30))
            self.assertIsNone(D['screen_loop'](Screen('Q'), ready, 30))
            self.assertEqual(D['screen_loop'](Screen('G'), ready, 30), action)
            verify = D['Action']('TASK-029', 'verify')
            stopped = SimpleNamespace(refresh=lambda: D['View'](verify=verify))
            self.assertEqual(D['screen_loop'](Screen('G', 'V'), stopped, 30), verify)
            self.assertIsNone(D['screen_loop'](Screen('V', 'Q'), waiting, 30))
            self.assertIsNone(D['screen_loop'](Screen('V', 'Q'), ready, 30))
            prefs = D['ScreenPrefs']()
            pr_pending = SimpleNamespace(refresh=lambda: D['View'](tip=SHA, note='Waiting for PR checks'))
            self.assertEqual(D['screen_loop'](Screen('H', 'P'), pr_pending, 30, prefs=prefs), D['PlanRequest'](SHA))
            self.assertTrue(prefs.history)
            self.assertIsNone(D['screen_loop'](Screen('P', 'Q'), waiting, 30, prefs=prefs))
            self.assertTrue(prefs.history)


    def test_history_hides_only_done_without_mutating_ledger_view(self):
        rows = [('DONE', 'TASK-002', 'Done fixture'), ('LANDED', 'TASK-028', 'Still needs reconciliation'),
                ('BLOCKED', 'TASK-029', 'Needs review'), ('NEXT', 'TASK-030', 'Eligible fixture')]
        action = D['Action']('TASK-030', 'start')
        view = D['View'](rows=rows[:], action=action)
        active = '\n'.join(D['lines'](view))
        self.assertNotIn('TASK-002', active)
        self.assertIn('1 completed ticket(s) hidden', active)
        for status, task, _ in rows[1:]:
            self.assertRegex(active, rf'{status} +{task}')
        history = '\n'.join(D['lines'](view, history=True))
        self.assertIn('COMPLETED HISTORY (1; H hides)', history)
        self.assertIn('TASK-002', history)
        self.assertEqual(view.rows, rows)
        self.assertEqual(view.action, action)

    def test_main_timing_and_link_do_not_advance_until_passed_for_exact_sha(self):
        base = dict(sha=SHA, run_id=99, attempt=1, started_at=START)
        go, lines = D['main_ci_view'](dict(base, phase='running'), SHA, now=NOW)
        self.assertFalse(go)
        self.assertIn('25m 00s elapsed', lines[0])
        self.assertTrue(lines[1].endswith('/actions/runs/99'))
        go, lines = D['main_ci_view'](dict(base, phase='passed', completed_at=END), SHA, now=NOW)
        self.assertTrue(go)
        self.assertIn('20m 15s verify job runtime', lines[0])
        for changed in (dict(sha='b' * 40), dict(run_id=True), dict(phase='failed', conclusion='failure')):
            self.assertFalse(D['main_ci_view'](dict(base, phase='passed') | changed, SHA, now=NOW)[0])

    def test_pr_timing_and_link_are_only_rendered_when_supported(self):
        pending = dict(checks='waiting', check=dict(started_at=START, url=LINK))
        self.assertIn('25m 00s', D['pr_ci_view'](pending, now=NOW)[0])
        self.assertIn(LINK, D['pr_ci_view'](pending, now=NOW)[1])
        finished = dict(checks='passing', check=dict(started_at=START, completed_at=END))
        self.assertIn('20m 15s', D['pr_ci_view'](finished, now=NOW)[0])
        bogus = dict(checks='waiting', check=dict(started_at='0001-01-01T00:00:00Z', url='https://example.invalid/'))
        self.assertEqual(D['pr_ci_view'](bogus, now=NOW), [])
        self.assertEqual(D['elapsed'](END, START, now=NOW), '')
        self.assertEqual(D['elapsed']('2028-01-01T00:00:00Z', active=True, now=NOW), '')


class BridgeTests(unittest.TestCase):
    def test_required_checks_bucket_classification(self):
        gh = G['GitHub'](['not-a-real-gh'])
        for buckets, rc, status in [(['pending'], 8, 'waiting'), (['pass', 'fail'], 1, 'failing'),
                                    (['pending', 'cancel'], 8, 'failing'), (['pass'], 0, 'passing'),
                                    (['pass'], 1, 'unknown'), ([], 0, 'unknown'), (['other'], 0, 'unknown')]:
            with self.subTest(buckets=buckets, rc=rc), patch.object(
                    gh, 'call', return_value=outcome([{'bucket': b} for b in buckets], rc)) as call:
                self.assertEqual(gh.dashboard_checks(42), (status, None))
                call.assert_called_once_with('pr', 'checks', '42', '--repo', G['REPO'], '--required', '--json', 'bucket,startedAt,completedAt,link')

    def test_selected_check_timing_uses_pending_required_check_only(self):
        gh = G['GitHub'](['not-a-real-gh'])
        rows = [dict(bucket='pass', startedAt=START, completedAt=END, link=LINK),
                dict(bucket='pending', startedAt=END, completedAt='0001-01-01T00:00:00Z', link=LINK)]
        with patch.object(gh, 'call', return_value=outcome(rows, 8)):
            self.assertEqual(gh.dashboard_checks(42), ('waiting', dict(started_at=END, completed_at=None, url=LINK)))

    def test_prs_only_from_casting_same_repository_review_heads(self):
        gh = G['GitHub'](['not-a-real-gh'])
        with patch.object(gh, 'call', side_effect=[outcome([pull(), pull(43, repo='fork/casting'),
                                                             pull(44, branch='other-branch')]),
                                                   outcome([{'bucket': 'pending'}], 8)]) as call:
            rows = gh.dashboard_prs()
        self.assertEqual(rows, [dict(number=42, branch='review/task-028', sha=SHA, draft=False,
                                     auto_merge=True, checks='waiting')])
        self.assertEqual(call.call_args_list[0].args,
                         ('api', '--hostname', 'github.com', f'repos/{G["REPO"]}/pulls?state=open&base=main&per_page=50', '--method', 'GET'))
        self.assertEqual(call.call_count, 2)
        with patch.object(gh, 'call', return_value=outcome([pull()] * 50)) as call:
            with self.assertRaises(G['Stop']):
                gh.dashboard_prs()
            self.assertEqual(call.call_count, 1)


class OfflinePollingTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix='ralph-dashboard-test-')
        self.addCleanup(directory.cleanup)
        self.repo = Path(directory.name) / 'main-source'
        self.repo.mkdir()
        self.git(self.repo, 'init', '-q', '-b', 'main')
        self.git(self.repo, 'config', 'user.email', 'fixture@example.invalid')
        self.git(self.repo, 'config', 'user.name', 'Fixture')
        docs = self.repo / 'docs'
        docs.mkdir()
        (docs / 'CAMPAIGN_LEDGER.md').write_text('''### [TASK-028] Already done
- **Status**: Done

### [TASK-029] Next test ticket
- **Status**: pending
- **Ralph Scope**: `src/example.ts`
- **Verification**: `npm run typecheck`
- **Commit**: `feat: test ticket`
''', encoding='utf-8')
        (docs / 'ROADMAP.md').write_text('## Step 2: Add a fixture roadmap item\n- **Status**: Ready\n')
        self.git(self.repo, 'add', '.')
        self.git(self.repo, 'commit', '-qm', 'fixture baseline')
        self.scratch = self.repo.parent / 'scratch'
        self.git(self.repo, 'clone', '-q', str(self.repo), str(self.scratch))
        self.git(self.repo, 'commit', '--allow-empty', '-qm', 'fixture newer main')
        self.tip = self.git(self.repo, 'rev-parse', 'HEAD').decode().strip()
        with patch.dict(os.environ, {'RALPH_CHECKOUT': str(self.scratch)}):
            self.dashboard = D['Dashboard']()
        # Use real local Git, disabling only the approved-remote predicate in this fixture.
        self.dashboard.r['main_sync_remote'].__globals__['SYNC_URLS'] = {os.fsencode(self.repo)}
        self.snapshot = self.local_state()
        self.requests = []
        self.prs = []
        self.ci = False
        self.broken = False
        self.landed = False
        self.command = D['command']

    @staticmethod
    def git(root, *args):
        return check_output(['git', '-C', str(root), *args], env=dict(os.environ, GIT_OPTIONAL_LOCKS='0'))

    def local_state(self):
        return (self.git(self.scratch, 'symbolic-ref', 'HEAD'), self.git(self.scratch, 'rev-parse', 'HEAD'),
                self.git(self.scratch, 'status', '--porcelain'), (self.scratch / '.git/index').read_bytes())

    def fake_reads(self, args, **kwargs):
        if args[0] == 'bash':
            self.requests.append(tuple(args[2:]))
            if args[2] == 'dashboard-prs':
                return outcome({'open_reviews': self.prs}, 1 if self.broken else 0)
            if args[2:] == ['dashboard-main-ci', self.tip]:
                return outcome(dict(sha=self.tip, phase='passed' if self.ci else 'running', run_id=99, attempt=1))
            raise AssertionError(f'Unexpected action: {args!r}')
        if args[:3] == ['python3', str(D['RUNNER']), 'review-landed']:
            self.assertEqual(args[3:], ['TASK-028', '--tip', self.tip])
            return outcome(None, 0 if self.landed else 3)
        return self.command(args, **kwargs)

    def refresh(self):
        with patch.dict(D['Dashboard'].refresh.__globals__, {'command': self.fake_reads}):
            return self.dashboard.refresh()

    def test_snapshot_fetches_only_origin_main_and_never_writes_checkout(self):
        self.prs = [dict(number=42, branch='review/task-028', sha=SHA, draft=False, auto_merge=True, checks='waiting')]
        view = self.refresh()
        self.assertFalse(view.read_error, view.note)
        self.assertEqual(view.tip, self.tip)
        self.assertEqual([(s, task) for s, task, _ in view.rows], [('DONE','TASK-028'), ('NEXT','TASK-029')])
        self.assertIn('waiting for PR checks', '\n'.join(D['lines'](view)))
        self.assertIn('waiting for required PR checks', view.note)
        self.assertIsNone(view.action)
        self.assertIsNone(view.verify)
        self.assertEqual(self.requests, [('dashboard-prs',)])
        self.assertEqual(self.snapshot, self.local_state())
        self.assertEqual(self.git(self.scratch, 'rev-parse', 'origin/main').decode().strip(), self.tip)
        self.prs = []
        self.assertIsNone(self.refresh().action)
        self.ci = True
        ready = self.refresh()
        self.assertEqual(ready.action.task, 'TASK-029')
        self.assertEqual(ready.action.basis[0], self.tip)
        self.assertEqual(self.snapshot, self.local_state())
        self.broken = True
        view = self.refresh()
        self.assertTrue(view.read_error)
        self.assertIsNone(view.action)
        self.assertIn('not confirmed', '\n'.join(D['lines'](view)))

    def test_once_on_open_pr_never_launches_even_with_green_checks(self):
        self.prs = [dict(number=42, branch='review/task-028', sha=SHA, draft=False, auto_merge=True, checks='passing')]
        globs = D['main'].__globals__
        with patch.dict(globs, {'Dashboard': lambda: self.dashboard, 'command': self.fake_reads}), \
                patch.object(sys, 'argv', [str(TOOLS / 'ralph-dashboard.py'), '--once']), \
                redirect_stdout(out := io.StringIO()):
            self.assertEqual(D['main'](), 0)
        self.assertIn('merge not confirmed', out.getvalue())
        self.assertEqual(self.requests, [('dashboard-prs',)])
        self.assertEqual(self.local_state(), self.snapshot)

    def test_review_branch_only_advances_after_landing_then_exact_green(self):
        self.git(self.scratch, 'switch', '-qc', 'review/task-028')
        snapshot = self.local_state()
        self.assertIsNone(self.refresh().action)
        self.assertEqual(self.requests, [('dashboard-prs',)])
        self.landed = True
        still_running = self.refresh()
        self.assertIsNone(still_running.action)
        self.assertIn('landed; main CI is not green yet', still_running.note)
        self.assertIn('running', still_running.ci[0])
        self.assertEqual(self.requests[-1], ('dashboard-main-ci', self.tip))
        self.ci = True
        view = self.refresh()
        self.assertEqual(view.action.task, 'TASK-029')
        self.assertIn('TASK-028 landed', view.note)
        self.assertEqual(snapshot, self.local_state())

    def stopped_checkout(self, *, with_lock=True):
        self.git(self.scratch, 'switch', '-qc', 'review/task-029')
        state_path = self.scratch / '.git/dahlcode-ralph-batch'
        state_path.mkdir(mode=0o700)
        self.edit = self.scratch / 'src/example.ts'
        self.edit.parent.mkdir()
        self.edit.write_text('export const example = 1;\n')
        self.receipt = state_path / 'terminal-last-run.json'
        self.receipt.write_text(json.dumps(dict(schema=1, task='TASK-029', phase='stopped',
                                                lock_retained=with_lock, finished_utc=END)))
        self.receipt.chmod(0o600)
        self.lock = state_path / 'writer.lock'
        if with_lock:
            self.lock.write_bytes(b'headless-pilot:' + b'a' * 32 + b'\n')
            self.lock.chmod(0o600)
            self._owner = 'exited'
            mocked = patch.dict(self.dashboard.r, {'lock_owner_status': lambda *args: self._owner})
            mocked.start()
            self.addCleanup(mocked.stop)

    def test_retained_lock_offers_only_v_and_handoff_is_checks_only(self):
        self.stopped_checkout()
        baseline = self.local_state()
        retained = self.lock.read_bytes()
        view = self.refresh()
        self.assertEqual(view.verify.task, 'TASK-029')
        self.assertIsNone(view.action)
        self.assertIn('V verifies existing edits', '\n'.join(D['lines'](view)))
        self.assertEqual(self.requests, [])
        expected = [sys.executable, str(D['RUNNER']), 'TASK-029', '--review-existing']
        real_run = subprocess.run
        calls = []

        def fake_run(args, **kwargs):
            if args == expected:
                calls.append(args)
                self.assertNotIn('stdin', kwargs)  # do not supply the recovery response
                self.assertEqual(kwargs['cwd'], self.scratch)
                self.assertEqual(self.lock.read_bytes(), retained)
                with self.assertRaises(D['Stop']):
                    with D['view_lock'](self.scratch):
                        self.fail('The checkout guard was not held during verification')
                return outcome(None)
            return real_run(args, **kwargs)

        with patch.object(subprocess, 'run', side_effect=fake_run):
            self.assertEqual(self.dashboard.verify_existing(view.verify), 0)
        self.assertEqual(calls, [expected])
        self.assertEqual(self.local_state(), baseline)
        self.assertEqual(self.lock.read_bytes(), retained)

    def test_v_pauses_if_edit_bytes_changed_and_never_offers_for_busy_or_unrelated_work(self):
        self.stopped_checkout()
        v = self.refresh().verify
        self.assertIsNotNone(v)
        self.edit.write_text('export const example = 2;\n')
        with self.assertRaisesRegex(D['Stop'], 'changed'):
            self.dashboard.verify_existing(v)
        for owner in ('live', 'unknown', 'legacy or unrecorded'):
            self._owner = owner
            self.assertIsNone(self.refresh().verify)
        self._owner = 'exited'
        (self.scratch / 'unrelated.txt').write_text('unrelated\n')
        self.assertIsNone(self.refresh().verify)

    def test_no_lock_stopped_receipt_offers_v_until_pr_appears_or_checks_pass(self):
        self.stopped_checkout(with_lock=False)
        self.assertIsNotNone(self.refresh().verify)
        self.prs = [dict(number=52, branch='review/task-029', sha=SHA, draft=False, auto_merge=False, checks='passing')]
        pr_view = self.refresh()
        self.assertIsNone(pr_view.verify)
        self.assertIsNone(pr_view.action)
        self.assertIn('checks green; merge not confirmed (auto-merge off)', pr_view.note)
        self.prs = []
        r = self.dashboard.r
        root = self.scratch
        head = self.git(root, 'rev-parse', 'HEAD').decode().strip()
        snap = r['snapshot'](root, 'TASK-029', ('src/example.ts',))
        self.receipt.write_text(json.dumps(dict(schema=1, task='TASK-029', phase='verified', base_head=head,
                                                verified_diff=r['diff_fingerprint'](snap), checks=[dict(program='npm', exit=0)])))
        ready = self.refresh()
        self.assertIsNone(ready.verify)
        self.assertEqual(ready.action.mode, 'review')

    def test_plan_uses_actual_main_not_dirty_review_and_does_not_contact_github(self):
        self.stopped_checkout(with_lock=False)
        view = self.refresh()
        request = D['PlanRequest'](view.tip)
        self.assertEqual(request.tip, self.tip)
        self.requests.clear()
        # Deliberately corrupt only the worker's uncommitted roadmap. Planner must not read it.
        local_roadmap = self.scratch / 'docs/ROADMAP.md'
        local_roadmap.write_text('local draft NOT part of main\n')
        before = self.local_state(), local_roadmap.read_bytes(), self.receipt.read_bytes()
        with patch.dict(D['Dashboard'].prepare_plan.__globals__, {'command': self.fake_reads}):
            prompt = self.dashboard.prepare_plan(request)
            custom = self.dashboard.prepare_plan(request, '--help')  # literal idea, not a flag
        self.assertIn(f'Use committed project context at {self.tip}', prompt)
        self.assertIn('Suggested next: Step 2', prompt)
        self.assertIn('### [TASK-030]', prompt)
        self.assertNotIn('NOT part of main', prompt)
        self.assertIn('Feature idea from the owner: --help', custom)
        self.assertEqual(self.requests, [])
        self.assertEqual((self.local_state(), local_roadmap.read_bytes(), self.receipt.read_bytes()), before)
        for idea in ('a\nb', 'a' * 2001):
            with self.assertRaises(D['Stop']):
                self.dashboard.prepare_plan(request, idea)
        with self.assertRaisesRegex(D['Stop'], 'view of main changed'):
            self.dashboard.prepare_plan(D['PlanRequest']('a' * 40))

    def test_launcher_lock_blocks_poll_without_changing_checkout(self):
        fd = os.open(self.scratch / '.git', os.O_RDONLY | os.O_DIRECTORY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            view = self.refresh()
        finally:
            os.close(fd)
        self.assertIsNone(view.action)
        self.assertIn('locked', view.note)
        self.assertEqual(self.requests, [])
        self.assertEqual(self.snapshot, self.local_state())


if __name__ == '__main__':
    unittest.main()

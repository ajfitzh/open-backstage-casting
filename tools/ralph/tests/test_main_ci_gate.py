#!/usr/bin/env python3
"""Offline contract fixtures for the exact-main CI guard."""

from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import runpy
from subprocess import CompletedProcess
import unittest

R = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'gh-toolbox' / 'gh-ralph-pr.py'))
GitHub, Stop, REPO = R['GitHub'], R['Stop'], R['REPO']
SHA = 'a' * 40
OLD_SHA = 'b' * 40


def run(**changes):
    return dict({'id': 101, 'run_number': 10, 'run_attempt': 2, 'head_sha': SHA,
                 'head_branch': 'main', 'event': 'push', 'status': 'completed',
                 'conclusion': 'success'}, **changes)


def job(**changes):
    return dict({'name': 'verify', 'head_sha': SHA, 'run_id': 101, 'status': 'completed',
                 'conclusion': 'success'}, **changes)


def page(key, rows, total=None):
    return {key: rows, 'total_count': len(rows) if total is None else total}


class FixtureGitHub(GitHub):
    def __init__(self, *responses):
        super().__init__(['fake-gh'])
        self.responses = iter(responses)
        self.requests = []

    def call(self, *args):
        self.requests.append(args)
        # Use real parsing but prohibit real network and non-GET operations.
        assert args[:3] == ('api', '--hostname', 'github.com') and args[4:] == ('--method', 'GET'), args
        response = next(self.responses)
        if isinstance(response, int):
            return CompletedProcess(args, response, stdout=b'', stderr=b'fixture-private-token')
        return CompletedProcess(args, 0, stdout=json.dumps(response).encode(), stderr=b'')


class MainCIGateTests(unittest.TestCase):
    def test_dashboard_describes_queued_running_and_completed_attempt(self):
        start, end = '2026-12-18T13:00:00Z', '2026-12-18T13:20:15Z'
        for attempt, status, field, expected in [
            (1, 'queued', 'created_at', start), (2, 'queued', 'created_at', None),
            (2, 'in_progress', 'run_started_at', start),
        ]:
            with self.subTest(attempt=attempt, status=status):
                gh = FixtureGitHub(page('workflow_runs', [run(status=status, run_attempt=attempt, **{field: start})]))
                phase = 'running' if status == 'in_progress' else 'queued'
                self.assertEqual(gh.dashboard_main_ci(SHA),
                                 dict(sha=SHA, phase=phase, run_id=101, attempt=attempt, started_at=expected))
                self.assertEqual(len(gh.requests), 1)
        complete = page('workflow_runs', [run()])
        good = page('jobs', [job(started_at=start, completed_at=end)])
        success = FixtureGitHub(complete, good, complete).dashboard_main_ci(SHA)
        self.assertEqual(success, dict(sha=SHA, phase='passed', run_id=101, attempt=2, started_at=start, completed_at=end))
        bad = page('jobs', [job(conclusion='failure', started_at=start, completed_at=end)])
        failure = FixtureGitHub(complete, bad).dashboard_main_ci(SHA)
        self.assertEqual(failure, dict(success, phase='failed', conclusion='failure'))

    def test_dashboard_never_reports_green_on_attempt_change_wrong_commit_or_api_failure(self):
        complete = page('workflow_runs', [run()])
        good = page('jobs', [job()])
        for gh in (FixtureGitHub(complete, good, page('workflow_runs', [run(run_attempt=3, status='queued')])),
                   FixtureGitHub(page('workflow_runs', [run(head_sha=OLD_SHA)])), FixtureGitHub(1)):
            progress = gh.dashboard_main_ci(SHA)
            self.assertEqual(progress['phase'], 'unverified')
            self.assertNotIn('fixture-private-token', json.dumps(progress))

    def test_reads_latest_exact_main_push_and_job_attempt_only(self):
        complete = page('workflow_runs', [run(), run(id=100, run_number=9)])
        gh = FixtureGitHub(complete, page('jobs', [job(name='not-verify'), job()]), complete)
        with redirect_stdout(out := io.StringIO()):
            gh.require_main_ci(SHA)
        self.assertIn('Main CI / verify passed for aaaaaaaaaaaa (attempt 2)', out.getvalue())
        self.assertIn(f'https://github.com/{REPO}/actions/runs/101', out.getvalue())
        self.assertEqual([a[3] for a in gh.requests], [
            f'repos/{REPO}/actions/workflows/ci.yml/runs?branch=main&event=push&head_sha={SHA}&per_page=50',
            f'repos/{REPO}/actions/runs/101/attempts/2/jobs?per_page=50',
            f'repos/{REPO}/actions/workflows/ci.yml/runs?branch=main&event=push&head_sha={SHA}&per_page=50',
        ])

    def test_latest_failure_does_not_reuse_older_green(self):
        complete = page('workflow_runs', [run(id=100, run_number=9), run(conclusion='failure')])
        gh = FixtureGitHub(complete, page('jobs', [job(conclusion='failure')]))
        with self.assertRaisesRegex(Stop, 'not successful \\(failure\\)'):
            gh.require_main_ci(SHA)
        self.assertEqual(2, len(gh.requests))
        self.assertIn('/101/attempts/2/jobs', gh.requests[1][3])

    def test_pending_latest_run_blocks_before_reading_jobs(self):
        gh = FixtureGitHub(page('workflow_runs', [run(status='in_progress', conclusion=None), run(id=100, run_number=9)]))
        with self.assertRaisesRegex(Stop, 'not complete \\(in_progress\\)'):
            gh.require_main_ci(SHA)
        self.assertEqual(1, len(gh.requests))

    def test_missing_wrong_context_and_truncated_data_stop(self):
        fixtures = [
            (page('workflow_runs', []), 'No existing'),
            (page('workflow_runs', [run(head_sha=OLD_SHA)]), 'mismatched or ambiguous'),
            (page('workflow_runs', [run(event='pull_request')]), 'mismatched or ambiguous'),
            (page('workflow_runs', [run(head_branch='review/task-028')]), 'mismatched or ambiguous'),
            (page('workflow_runs', [run(), run(id=100)]), 'mismatched or ambiguous'),
            (page('workflow_runs', [run()], total=100), 'incomplete or malformed'),
        ]
        for fixture, reason in fixtures:
            with self.subTest(fixture=fixture), self.assertRaisesRegex(Stop, reason):
                FixtureGitHub(fixture).require_main_ci(SHA)

    def test_failed_or_mismatched_jobs_never_pass(self):
        fixtures = [
            ([], 'exactly one verify job'),
            ([job(name='verify / unit')], 'exactly one verify job'),
            ([job(), job()], 'exactly one verify job'),
            ([job(run_attempt=1)], 'selected commit and attempt'),
            ([job(head_sha=OLD_SHA)], 'selected commit and attempt'),
            ([job(run_id=100)], 'selected commit and attempt'),
            ([job(conclusion='skipped')], 'not successful \\(skipped\\)'),
            ([job(conclusion='cancelled')], 'not successful \\(cancelled\\)'),
            ([job(status='queued', conclusion=None)], 'not successful \\(queued\\)'),
        ]
        complete = page('workflow_runs', [run()])
        for jobs, reason in fixtures:
            with self.subTest(jobs=jobs), self.assertRaisesRegex(Stop, reason):
                FixtureGitHub(complete, page('jobs', jobs)).require_main_ci(SHA)

    def test_attempt_change_during_check_blocks(self):
        gh = FixtureGitHub(page('workflow_runs', [run()]), page('jobs', [job()]),
                           page('workflow_runs', [run(run_attempt=3, status='queued', conclusion=None)]))
        with self.assertRaisesRegex(Stop, 'attempt changed during preflight'):
            gh.require_main_ci(SHA)

    def test_api_failure_sanitized_and_invalid_sha_never_sent(self):
        gh = FixtureGitHub(1)
        with self.assertRaisesRegex(Stop, 'full fetched main SHA'):
            gh.require_main_ci('main?unexpected')
        self.assertEqual([], gh.requests)
        with self.assertRaises(Stop) as ctx:
            gh.require_main_ci(SHA)
        self.assertIn('Could not read ci.yml runs', str(ctx.exception))
        self.assertNotIn('fixture-private-token', str(ctx.exception))


if __name__ == '__main__':
    unittest.main()

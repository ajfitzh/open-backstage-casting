#!/usr/bin/env python3
"""Host-side bridge to the existing isolated GitHub CLI toolbox."""
import json
from datetime import datetime
from pathlib import PurePosixPath
import re
import subprocess
import sys
import time

OWNER = 'ajfitzh'
REPO = OWNER + '/open-backstage-casting'
ENDPOINT = 'repos/' + REPO
BASE = 'main'
CI_WORKFLOW = 'ci.yml'
CI_JOB = 'verify'
CI_PAGE_SIZE = 50
LEDGER = 'docs/CAMPAIGN_LEDGER.md'
SHA = re.compile(r'[0-9a-f]{40}\Z')
TASK = re.compile(r'TASK-(?!000)[0-9]{3,5}\Z')
ACTIONS_LINK = re.compile(rf'https://github[.]com/{re.escape(REPO)}/actions/runs/[1-9][0-9]{{0,18}}(?:/job/[1-9][0-9]{{0,18}})?\Z')
UTC_STAMP = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\Z')
REVIEW = re.compile(r'review/task-(?!000)[0-9]{3,5}(?:-[a-z0-9][a-z0-9-]{0,55})?\Z')


class Stop(Exception):
    pass


def demand(value, message):
    if not value:
        raise Stop(message)


def ci_rows(payload, key):
    rows = payload.get(key) if isinstance(payload, dict) else None
    total = payload.get('total_count') if isinstance(payload, dict) else None
    demand(isinstance(rows, list) and type(total) is int and 0 <= total == len(rows) <= CI_PAGE_SIZE
           and all(isinstance(row, dict) for row in rows),
           'GitHub returned incomplete or malformed CI results. No baseline pass established.')
    return rows


def ci_id(value):
    # IDs and counters are the only GitHub response values interpolated into paths.
    return type(value) is int and 0 < value <= 2**63 - 1


def ci_status(row):
    status, conclusion = row.get('status'), row.get('conclusion')
    valid_statuses = ('queued', 'in_progress', 'pending', 'waiting', 'requested', 'completed')
    valid_conclusions = ('success', 'failure', 'cancelled', 'skipped', 'neutral', 'stale',
                         'timed_out', 'action_required', 'startup_failure')
    if status == 'completed' and conclusion in valid_conclusions:
        return conclusion
    return status if status in valid_statuses and status != 'completed' else 'unknown'


def ci_stamp(value):
    if isinstance(value, str) and UTC_STAMP.fullmatch(value):
        try:
            if datetime.fromisoformat(value[:-1] + '+00:00').year >= 2008:
                return value
        except ValueError:
            pass
    return None


class GitHub:
    def __init__(self, argv, timeout=90):
        self.argv = argv
        self.timeout = timeout
        demand(bool(argv), 'No GitHub toolbox command.')

    def call(self, *args):
        return subprocess.run([*self.argv, *args], stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=self.timeout, check=False)

    def parsed(self, *args):
        result = self.call(*args)
        demand(result.returncode == 0, f'GitHub {args[0]} request failed (exit {result.returncode}).')
        if len(result.stdout) > 4 * 1024 * 1024:
            raise Stop('GitHub response was larger than expected.')
        return json.loads(result.stdout)

    def api(self, path, *args):
        return self.parsed('api', '--hostname', 'github.com', path, *args)

    def dashboard_checks(self, number):
        """Summarize required checks and select one representative check for timing."""
        try:
            result = self.call('pr', 'checks', str(number), '--repo', REPO,
                               '--required', '--json', 'bucket,startedAt,completedAt,link')
            if result.returncode not in (0, 1, 8) or len(result.stdout) > 65536:
                return 'unknown', None
            rows = json.loads(result.stdout)
        except (OSError, ValueError, subprocess.SubprocessError):
            return 'unknown', None
        if not isinstance(rows, list) or not 0 < len(rows) <= 100 or not all(isinstance(row, dict) for row in rows):
            return 'unknown', None
        buckets = [row.get('bucket') for row in rows]
        if any(bucket in ('fail', 'cancel') for bucket in buckets):
            status, selected = 'failing', ('fail', 'cancel')
        elif any(bucket == 'pending' for bucket in buckets):
            status, selected = 'waiting', ('pending',)
        elif result.returncode == 0 and all(bucket == 'pass' for bucket in buckets):
            status, selected = 'passing', ('pass',)
        else:
            return 'unknown', None
        candidates = []
        for row in rows:
            if row.get('bucket') not in selected:
                continue
            start, end = ci_stamp(row.get('startedAt')), ci_stamp(row.get('completedAt'))
            link = row.get('link')
            link = link if isinstance(link, str) and ACTIONS_LINK.fullmatch(link) else None
            if (status == 'waiting' and end is not None) or (start and end and end < start):
                continue
            if start or link:
                candidates.append(dict(url=link, started_at=start, completed_at=end))
        if status == 'waiting':
            hit = min(candidates, key=lambda c: (c['started_at'] is None, c['started_at'] or '', c['url'] is None), default=None)
        else:
            hit = max(candidates, key=lambda c: (c['completed_at'] or '', c['started_at'] or '', c['url'] is not None), default=None)
        return status, hit

    def dashboard_prs(self):
        rows = self.api(f'{ENDPOINT}/pulls?state=open&base={BASE}&per_page=50', '--method', 'GET')
        demand(isinstance(rows, list) and len(rows) < 50,
               'Open PR list is incomplete. No dashboard PR status was inferred.')
        reviews = []
        for row in rows:
            demand(isinstance(row, dict), 'Malformed open PR list.')
            head, base = row.get('head') or {}, row.get('base') or {}
            branch = head.get('ref')
            if not isinstance(branch, str) or not REVIEW.fullmatch(branch):
                continue
            if (head.get('repo') or {}).get('full_name') != REPO:
                continue  # never treat a fork head as a Ralph review branch
            number, sha = row.get('number'), head.get('sha')
            demand(row.get('state') == 'open' and base.get('ref') == BASE
                   and (base.get('repo') or {}).get('full_name') == REPO
                   and ci_id(number) and isinstance(sha, str) and SHA.fullmatch(sha), 'Malformed Ralph PR metadata.')
            reviews.append(dict(number=number, branch=branch, sha=sha, draft=row.get('draft') is True,
                                auto_merge=(row['auto_merge'] is not None if 'auto_merge' in row else None)))
        # This is a one-checkout display, not an unbounded repo-wide poll.
        demand(len(reviews) <= 4, 'More than four open Ralph PRs; inspect GitHub directly.')
        for row in reviews:
            row['checks'], check = self.dashboard_checks(row['number'])
            if check is not None:
                row['check'] = check
        return reviews

    def latest_main_push_run(self, sha):
        path = (f'{ENDPOINT}/actions/workflows/{CI_WORKFLOW}/runs?branch={BASE}'
                f'&event=push&head_sha={sha}&per_page={CI_PAGE_SIZE}')
        try:
            rows = ci_rows(self.api(path, '--method', 'GET'), 'workflow_runs')
        except Stop as exc:
            raise Stop(f'Could not read {CI_WORKFLOW} runs for main at {sha[:12]}. {exc}') from exc
        demand(bool(rows), f'No existing {CI_WORKFLOW} push run for main at {sha[:12]}. '
               f'Check GitHub Actions: https://github.com/{REPO}/actions/workflows/{CI_WORKFLOW}')
        # Do not accept a PR run, any other SHA, or ambiguous ordering. The
        # workflow is already pinned by the REST path; run_number orders its runs.
        demand(all(row.get('head_sha') == sha and row.get('head_branch') == BASE
                   and row.get('event') == 'push' and ci_id(row.get('id'))
                   and ci_id(row.get('run_number')) and ci_id(row.get('run_attempt')) for row in rows)
               and len({row['run_number'] for row in rows}) == len(rows),
               'GitHub returned mismatched or ambiguous main CI runs. No baseline pass established.')
        return max(rows, key=lambda row: row['run_number'])

    def require_main_ci(self, sha, progress=None):
        demand(isinstance(sha, str) and SHA.fullmatch(sha), 'Use the full fetched main SHA for the CI preflight.')
        run = self.latest_main_push_run(sha)
        run_id, attempt = run['id'], run['run_attempt']
        link = f'https://github.com/{REPO}/actions/runs/{run_id}'
        if progress is not None:
            status = run.get('status')
            phase, start = 'unverified', None
            if status in ('queued', 'pending', 'waiting', 'requested'):
                phase = 'queued'
                # created_at is from the original run, not a later rerun.
                start = ci_stamp(run.get('created_at')) if attempt == 1 else None
            elif status == 'in_progress':
                phase, start = 'running', ci_stamp(run.get('run_started_at'))
            progress.update(phase=phase, run_id=run_id, attempt=attempt, started_at=start)
        demand(run.get('status') == 'completed',
               f'Main CI for {sha[:12]} is not complete ({ci_status(run)}). See {link}')
        job_path = f'{ENDPOINT}/actions/runs/{run_id}/attempts/{attempt}/jobs?per_page={CI_PAGE_SIZE}'
        try:
            rows = ci_rows(self.api(job_path, '--method', 'GET'), 'jobs')
        except Stop as exc:
            raise Stop(f'Could not read jobs for main CI at {sha[:12]}. See {link}. {exc}') from exc
        matching = [row for row in rows if row.get('name') == CI_JOB]
        demand(len(matching) == 1, f'Could not verify exactly one {CI_JOB} job in main CI attempt {attempt}. See {link}')
        job = matching[0]
        demand(job.get('head_sha') == sha and type(job.get('run_id')) is int and job['run_id'] == run_id
               and ('run_attempt' not in job or (type(job['run_attempt']) is int and job['run_attempt'] == attempt)),
               'Main CI job does not match the selected commit and attempt. No baseline pass established.')
        if progress is not None and job.get('status') == 'completed':
            progress.update(started_at=ci_stamp(job.get('started_at')), completed_at=ci_stamp(job.get('completed_at')))
            if ci_status(job) not in ('success', 'unknown'):
                progress.update(phase='failed', conclusion=ci_status(job))
        demand(job.get('status') == 'completed' and job.get('conclusion') == 'success',
               f'Main CI / {CI_JOB} is not successful ({ci_status(job)}) for {sha[:12]}, attempt {attempt}. See {link}')
        # A rerun may have been queued between the run and job responses.
        observed = self.latest_main_push_run(sha)
        demand((observed['id'], observed['run_attempt'], observed.get('status')) == (run_id, attempt, 'completed'),
               'Main CI run or attempt changed during preflight. Try again after it settles.')
        if progress is None:
            print(f'Main CI / {CI_JOB} passed for {sha[:12]} (attempt {attempt}): {link}', flush=True)
        else:
            progress['phase'] = 'passed'

    def dashboard_main_ci(self, sha):
        demand(isinstance(sha, str) and SHA.fullmatch(sha), 'Use the full fetched main SHA for the dashboard.')
        progress = dict(sha=sha, phase='unverified')
        try:
            self.require_main_ci(sha, progress=progress)
        except (Stop, ValueError, OSError, TypeError, AttributeError, subprocess.SubprocessError):
            # Report only bounded, validated metadata. No provider errors or logs.
            pass
        return progress

    def required_main(self):
        rules = self.api(f'{ENDPOINT}/rules/branches/{BASE}?per_page=100', '--paginate', '--slurp')
        demand(isinstance(rules, list) and all(isinstance(p, list) for p in rules),
               'Could not verify active rules on main.')
        for page in rules:
            for rule in page:
                if not isinstance(rule, dict) or rule.get('type') != 'required_status_checks':
                    continue
                checks = (rule.get('parameters') or {}).get('required_status_checks') or []
                if any(isinstance(x, dict) and isinstance(x.get('context'), str) and x['context'].strip() for x in checks):
                    return
        # A repository using classic branch protection instead of a ruleset can
        # qualify too. Read only; a permission error or empty response fails closed.
        classic = self.call('api', '--hostname', 'github.com', f'{ENDPOINT}/branches/{BASE}/protection')
        if classic.returncode == 0 and len(classic.stdout) <= 1024 * 1024:
            obj = json.loads(classic.stdout)
            if isinstance(obj, dict) and (obj.get('enforce_admins') or {}).get('enabled') is True:
                checks = obj.get('required_status_checks') or {}
                if any(isinstance(x, str) and x.strip() for x in checks.get('contexts') or []):
                    return
                if any(isinstance(x, dict) and isinstance(x.get('context'), str) and x['context'].strip()
                       for x in checks.get('checks') or []):
                    return
        raise Stop('No named required status check could be verified on main; auto-merge is blocked.')

    def ready(self):
        viewer = self.api('user')
        login = viewer.get('login') if isinstance(viewer, dict) else None
        demand(isinstance(login, str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}', login),
               'Could not confirm the authenticated GitHub user. Use your individual approved credential.')
        meta = self.api(ENDPOINT)
        demand(isinstance(meta, dict) and meta.get('full_name') == REPO and meta.get('default_branch') == BASE,
               'Unexpected GitHub repository or default branch.')
        permissions = meta.get('permissions')
        demand((isinstance(permissions, dict) and permissions.get('push') is True)
               or (permissions is None and login.casefold() == OWNER),
               'GitHub did not confirm write access to the Casting repository for this caller.')
        demand(meta.get('allow_auto_merge') is True and meta.get('allow_merge_commit') is True,
               'Repository auto-merge and the merge-commit method must already be enabled. No settings changed.')
        self.required_main()
        return login


    def visible_checks(self, number):
        # New-PR CI registration can lag PR creation. Only retry a missing list;
        # a failing check, permission error or malformed reply stops this run.
        deadline = time.monotonic() + 30
        while True:
            result = self.call('pr', 'checks', str(number), '--repo', REPO,
                               '--required', '--json', 'name,bucket')
            demand(len(result.stdout) <= 1024 * 1024, 'Required check response is larger than expected.')
            if result.returncode in (0, 8):
                rows = json.loads(result.stdout)
                demand(isinstance(rows, list), 'Could not verify required PR checks.')
                if rows:
                    demand(all(isinstance(r, dict) and isinstance(r.get('name'), str) and r['name']
                               and r.get('bucket') in ('pass', 'pending') for r in rows),
                           'One or more required PR checks are not passing or pending; no auto-merge requested.')
                    return
            else:
                msg = result.stderr.lower()
                demand(result.returncode == 1 and (b'no checks reported' in msg or b'no required checks reported' in msg),
                       'Required checks could not be verified or a check failed. No auto-merge requested.')
            remaining = deadline - time.monotonic()
            demand(remaining > 0, 'Required PR checks are not visible yet. Rerun next to resume this PR.')
            time.sleep(min(5, remaining))


def target_from_stream(stream):
    raw = stream.read(8193)
    demand(len(raw) <= 8192, 'Oversized approved PR target.')
    target = json.loads(raw)
    demand(isinstance(target, dict), 'Invalid approved PR target.')
    task = target.get('task')
    branch = target.get('branch')
    sha = target.get('sha')
    paths = target.get('paths')
    demand(isinstance(task, str) and TASK.fullmatch(task)
           and isinstance(branch, str) and re.fullmatch(r'review/' + task.lower() + r'(?:-[a-z0-9][a-z0-9-]{0,55})?', branch)
           and isinstance(sha, str) and SHA.fullmatch(sha), 'Invalid ticket, review ref or full approved SHA.')
    demand(isinstance(paths, list) and 2 <= len(paths) <= 61 and all(
        isinstance(x, str) and len(x) <= 250 and (x == LEDGER or (
            re.fullmatch(r'(?:app|components|hooks|lib|src)/[A-Za-z0-9_./()\[\]-]+\.(?:ts|tsx|css)', x)
            and '..' not in PurePosixPath(x).parts and x == PurePosixPath(x).as_posix())) for x in paths),
           'Unexpected approved PR file list.')
    demand(LEDGER in paths and len(set(paths)) == len(paths), 'Invalid one-card PR file list.')
    return task, branch, sha, set(paths)


def pr_matches(pr, branch, sha, author):
    demand(isinstance(pr, dict), 'Unexpected PR metadata.')
    head = pr.get('head') or {}
    base = pr.get('base') or {}
    number = pr.get('number')
    demand(type(number) is int and 1 <= number <= 9_999_999_999
           and pr.get('draft') is False and (pr.get('user') or {}).get('login', '').casefold() == author.casefold()
           and (head.get('repo') or {}).get('full_name') == REPO
           and (base.get('repo') or {}).get('full_name') == REPO
           and head.get('ref') == branch and head.get('sha') == sha and base.get('ref') == BASE,
           'PR is draft, was not opened by the authenticated user, or its repository/base/branch/head does not match.')
    return number


def describe_pr(gh, target):
    task, branch, sha, expected = target
    author = gh.ready()
    def branch_tip():
        ref = gh.api(f'{ENDPOINT}/git/ref/heads/{branch}')
        demand(isinstance(ref, dict) and ref.get('ref') == f'refs/heads/{branch}'
               and (ref.get('object') or {}).get('sha') == sha,
               'Remote branch no longer matches the approved SHA. No automatic merge.')

    matches = gh.api(f'{ENDPOINT}/pulls', '--method', 'GET', '-f', f'head={OWNER}:{branch}',
                     '-f', f'base={BASE}', '-f', 'state=all', '-f', 'per_page=2')
    demand(isinstance(matches, list) and len(matches) <= 1,
           'More than one PR or ambiguous lookup. No PR created or auto-merge requested.')
    if matches:
        number = pr_matches(matches[0], branch, sha, author)
    else:
        branch_tip()
        pr = gh.api(f'{ENDPOINT}/pulls', '--method', 'POST', '-f', f'head={branch}', '-f', f'base={BASE}',
                    '-F', 'draft=false', '-f', f'title={task}: Ralph reviewed changes',
                    '-f', f'body=Operator accepted Ralph verification and applicable manual checks. Reviewed head: `{sha}`.')
        number = pr_matches(pr, branch, sha, author)
        print(f'{task}: Created PR #{number}.', flush=True)

    endpoint = f'{ENDPOINT}/pulls/{number}'
    url = f'https://github.com/{REPO}/pull/{number}'
    print(f'{task}: {url}', flush=True)
    pr = gh.api(endpoint)
    demand(pr_matches(pr, branch, sha, author) == number, 'PR number changed.')
    if pr.get('merged') is True and pr.get('state') == 'closed':
        print(f'{task}: PR already merged; no duplicate request.', flush=True)
        return
    demand(pr.get('state') == 'open' and pr.get('merged') is False,
           'Matching PR is not open or was closed without merging. No duplicate PR created.')
    branch_tip()
    changes = gh.api(f'{endpoint}/files?per_page=100')
    demand(isinstance(changes, list) and len(changes) == pr.get('changed_files') == len(expected)
           and all(isinstance(x, dict) and x.get('status') in {'added', 'modified'} and not x.get('previous_filename')
                   and isinstance(x.get('filename'), str) for x in changes)
           and {x['filename'] for x in changes} == expected,
           'PR file list differs from the accepted code and ledger. No automatic merge.')
    demand('auto_merge' in pr, 'GitHub did not report PR auto-merge state.')
    if pr['auto_merge'] is not None:
        print(f'{task}: Auto-merge is already enabled for this PR.', flush=True)
        return
    gh.visible_checks(number)
    # Recheck protection and the live PR immediately before the SHA-bound request.
    gh.required_main()
    pr = gh.api(endpoint)
    demand(pr_matches(pr, branch, sha, author) == number and pr.get('state') == 'open'
           and pr.get('merged') is False and pr.get('changed_files') == len(expected) and 'auto_merge' in pr,
           'PR changed during preflight. No auto-merge requested.')
    if pr['auto_merge'] is not None:
        print(f'{task}: Auto-merge is already enabled for this PR.', flush=True)
        return
    result = gh.call('pr', 'merge', str(number), '--repo', REPO, '--merge', '--auto', '--match-head-commit', sha)
    demand(result.returncode == 0,
           f'GitHub did not confirm auto-merge (exit {result.returncode}). Existing PR retained; inspect the reported PR and rerun the same command.')
    print(f'{task}: GitHub accepted merge-when-ready for PR #{number}. Required checks and reviews still apply.', flush=True)


def main(args):
    if args[:1] == ['main-ci']:
        demand(len(args) >= 4 and args[2] == '--', 'Invalid main CI bridge invocation.')
        GitHub(args[3:]).require_main_ci(args[1])
        return
    if args[:1] == ['dashboard-main-ci']:
        demand(len(args) >= 4 and args[2] == '--', 'Invalid dashboard main CI bridge invocation.')
        print(json.dumps(GitHub(args[3:], timeout=8).dashboard_main_ci(args[1])), flush=True)
        return
    if args[:1] == ['dashboard-prs']:
        demand(len(args) >= 3 and args[1] == '--', 'Invalid dashboard bridge invocation.')
        print(json.dumps({'open_reviews': GitHub(args[2:], timeout=8).dashboard_prs()}), flush=True)
        return
    if len(args) < 3 or args[0] not in ('ready', 'publish') or args[1] != '--':
        raise Stop('Invalid toolbox bridge invocation.')
    gh = GitHub(args[2:])
    if args[0] == 'ready':
        gh.ready()
        print('GitHub toolbox ready: repo auto-merge enabled and required status checks verified on main.', flush=True)
    else:
        describe_pr(gh, target_from_stream(sys.stdin.buffer))


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except (Stop, OSError, ValueError, TypeError, AttributeError, subprocess.SubprocessError) as exc:
        # Never echo raw GitHub output or credentials. Only our own bounded error strings.
        print(f'STOP: {exc}' if isinstance(exc, Stop) else 'STOP: Could not validate or reach the GitHub toolbox.', file=sys.stderr)
        sys.exit(1)

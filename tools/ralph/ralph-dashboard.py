#!/usr/bin/env python3
"""Cast dashboard: poll read-only, and hand one explicitly chosen action to Ralph."""

import argparse
from contextlib import contextmanager
import curses
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
from queue import Empty, SimpleQueue
import re
import runpy
import subprocess
import sys
import tempfile
import threading
import time

TOOLS = Path(__file__).resolve().parent
RUNNER = TOOLS / 'ralphcode-one-pr-flow.py'
LAUNCHER = TOOLS / 'ralph-start.sh'
TOOLBOX = TOOLS / 'gh-toolbox/gh-box.sh'
REPO = 'ajfitzh/open-backstage-casting'
ACTIONS_LINK = re.compile(rf'https://github[.]com/{re.escape(REPO)}/actions/runs/[1-9][0-9]{{0,18}}(?:/job/[1-9][0-9]{{0,18}})?\Z')
UTC_STAMP = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\Z')
REVIEW = re.compile(r'review/(task-(?!000)[0-9]{3,5})(?:-[a-z0-9][a-z0-9-]{0,55})?\Z')
SHA = re.compile(r'[a-f0-9]{40}\Z')
TASK = re.compile(r'TASK-(?!000)[0-9]{3,5}\Z')
QUEUE_ROW = re.compile(r'^\s+(DONE|READY|NEXT|PENDING|WAITING|BLOCKED|LANDED)\s+(TASK-[0-9]{3,5})\s+(.*)$')
MAX_TEXT = 256 * 1024


class Stop(Exception):
    pass


def safe_text(value, limit=165):
    return ''.join(c if c.isprintable() else '?' for c in str(value))[:limit]


def command(args, cwd=None, timeout=35):
    return subprocess.run(args, cwd=cwd, env=dict(os.environ, GIT_TERMINAL_PROMPT='0', GIT_OPTIONAL_LOCKS='0'),
                          stdin=subprocess.DEVNULL, capture_output=True, check=False, timeout=timeout)


def require_output(result, error):
    if result.returncode != 0 or len(result.stdout) > MAX_TEXT:
        raise Stop(error)
    return result.stdout.decode('utf-8')


@contextmanager
def view_lock(root, *, exclusive=False):
    # GO's launcher takes this lock itself. V invokes the checks-only runner
    # directly, so hold it exclusively in the dashboard during that handoff.
    fd = os.open(root / '.git', os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        try:
            fcntl.flock(fd, (fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH) | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise Stop('Ralph launcher has this checkout locked; wait before taking another action.') from exc
        yield
    finally:
        os.close(fd)


@dataclass(frozen=True)
class Action:
    task: str
    mode: str
    basis: tuple = ()

    def argv(self):
        if not TASK.fullmatch(self.task) or self.mode not in ('review', 'start', 'verify'):
            raise Stop('Invalid dashboard action.')
        if self.mode == 'verify':
            return [sys.executable, str(RUNNER), self.task, '--review-existing']
        return ['bash', str(LAUNCHER), '--max-tickets', '1', '--verify-on-stop', self.task]


@dataclass(frozen=True)
class PlanRequest:
    tip: str


@dataclass
class ScreenPrefs:
    history: bool = False


@dataclass
class View:
    tip: str = ''
    branch: str = ''
    note: str = 'Refreshing ledger and GitHub status…'
    rows: list = field(default_factory=list)
    prs: list = field(default_factory=list)
    action: Action | None = None
    verify: Action | None = None
    prs_known: bool = False
    read_error: bool = False
    ci: list = field(default_factory=list)
    stamp: str = ''


def open_reviews(payload):
    prs = payload.get('open_reviews') if isinstance(payload, dict) else None
    if not isinstance(prs, list) or len(prs) > 4:
        raise Stop('Could not validate GitHub PR status.')
    for pr in prs:
        if (not isinstance(pr, dict) or type(pr.get('number')) is not int or not 1 <= pr['number'] < 2**63
                or not isinstance(pr.get('branch'), str) or not REVIEW.fullmatch(pr['branch'])
                or not isinstance(pr.get('sha'), str) or not SHA.fullmatch(pr['sha'])
                or type(pr.get('draft')) is not bool
                or ('auto_merge' not in pr or (pr['auto_merge'] is not None and type(pr['auto_merge']) is not bool))
                or pr.get('checks') not in ('passing', 'waiting', 'failing', 'unknown')):
            raise Stop('Could not validate a Ralph PR from GitHub.')
    if len({pr['number'] for pr in prs}) != len(prs):
        raise Stop('Ambiguous GitHub PR status.')
    return prs


def github_stamp(value):
    if isinstance(value, str) and UTC_STAMP.fullmatch(value):
        try:
            parsed = datetime.fromisoformat(value[:-1] + '+00:00')
            if parsed.year >= 2008:
                return parsed
        except ValueError:
            pass
    return None


def elapsed(start, end=None, *, active=False, now=None):
    first = github_stamp(start)
    now = now or datetime.now(timezone.utc)
    last = now if active and end is None else github_stamp(end)
    if first is None or last is None or not first <= last <= now:
        return ''
    minutes, seconds = divmod(int((last - first).total_seconds()), 60)
    return f'{minutes}m {seconds:02d}s' if minutes else f'{seconds}s'


def main_ci_view(payload, tip, *, now=None):
    prefix = f'Main CI / verify @ {tip[:12]}'
    fallback = [prefix + ': status unavailable.']
    if not isinstance(payload, dict) or payload.get('sha') != tip:
        return False, fallback
    run, attempt, phase = (payload.get(key) for key in ('run_id', 'attempt', 'phase'))
    if any(type(value) is not int or not 1 <= value < 2**63 for value in (run, attempt)):
        # The workflow page is a fallback, not a specific run link.
        return False, fallback + [f'https://github.com/{REPO}/actions/workflows/ci.yml']
    labels = {'queued': 'queued', 'running': 'running', 'passed': 'passed', 'failed': 'not successful',
              'unverified': 'result not verified'}
    if not isinstance(phase, str) or phase not in labels:
        return False, fallback
    description = f'{prefix}: {labels[phase]} (attempt {attempt})'
    conclusion = payload.get('conclusion')
    if phase == 'failed' and conclusion in ('failure', 'cancelled', 'timed_out', 'skipped', 'neutral', 'stale',
                                             'action_required', 'startup_failure'):
        description += f' — {conclusion}'
    active = phase in ('queued', 'running')
    duration = elapsed(payload.get('started_at'), payload.get('completed_at'), active=active, now=now)
    if duration and phase in ('queued', 'running', 'passed', 'failed'):
        description += f' — {duration} ' + ('elapsed' if active else 'verify job runtime')
    return phase == 'passed', [description, f'https://github.com/{REPO}/actions/runs/{run}']


def pr_ci_view(pr, *, now=None):
    check = pr.get('check')
    if not isinstance(check, dict):
        return []
    link = check.get('url')
    duration = elapsed(check.get('started_at'), check.get('completed_at'),
                       active=pr['checks'] == 'waiting', now=now)
    label = 'Required check elapsed' if pr['checks'] == 'waiting' else 'Required check runtime'
    details = ([f'  {label}: {duration}'] if duration else [])
    if isinstance(link, str) and ACTIONS_LINK.fullmatch(link):
        details.append('  ' + link)
    return details


def queue_rows(output, tip):
    if f'Ralph queue from committed ledger at {tip[:12]} (read-only):' not in output.splitlines():
        raise Stop('Could not confirm the queue plan came from fetched main.')
    rows = []
    for line in output.splitlines():
        match = QUEUE_ROW.fullmatch(line)
        if match:
            state, task, label = match.groups()
            rows.append((state, task, safe_text(label)))
    if len({row[1] for row in rows}) != len(rows) or sum(row[0] == 'NEXT' for row in rows) > 1:
        raise Stop('Queue output has ambiguous task state.')
    return rows


def pick_action(*, prs, writer, hidden, changes, current, verified, landed, next_task, ci_pass, branch='main'):
    if writer:
        return None, 'Writer lock present; inspect the active or stopped run. GO is off.'
    if hidden:
        return None, 'Hidden Git index flags; inspect the scratch checkout. GO is off.'
    if prs:
        if len(prs) == 1:
            pr = prs[0]
            if pr.get('draft'):
                reason = 'PR is still a draft'
            elif pr.get('checks') == 'waiting':
                reason = 'waiting for required PR checks'
            elif pr.get('checks') == 'failing':
                reason = 'required PR check failed; inspect the run'
            elif pr.get('checks') == 'passing':
                reason = 'checks green; merge not confirmed'
                if pr.get('auto_merge') is False:
                    reason += ' (auto-merge off)'
            else:
                reason = 'required PR checks unavailable'
            return None, f'Open Ralph PR: {reason}. GO is off.'
        return None, 'Open Ralph PRs: see each PR status below. GO is off.'
    if branch != 'main' and not current:
        return None, 'Checkout is not on main or a Ralph review branch. GO is off.'
    if changes:
        if current and verified:
            return Action(current, 'review'), f'{current}: local checks passed. GO opens human review.'
        return None, 'Unverified or unrelated local edits. Preserve them; GO is off.'
    if current and not landed:
        return None, f'{current}: no open PR and landing not confirmed. Inspect the review or its handoff.'
    if not next_task:
        return None, 'No eligible next ticket in the current ledger.'
    if not ci_pass:
        return None, 'Waiting for CI / verify to pass on this exact main commit. GO is off.'
    return Action(next_task, 'start'), f'{next_task}: ready to start one ticket with GO.'


class Dashboard:
    def __init__(self):
        info = command(['python3', str(TOOLS / 'host-config.py'), 'get', 'checkout']) if not os.environ.get('RALPH_CHECKOUT') else None
        configured = (require_output(info, 'Set up the scratch checkout with ralph-start.sh --configure.').strip()
                      if info is not None else os.environ['RALPH_CHECKOUT'])
        self.root = Path(configured).expanduser().resolve(strict=True)
        tool_git = command(['git','-C', str(TOOLS), 'rev-parse', '--show-toplevel'])
        tool_root = Path(tool_git.stdout.decode().strip()).resolve() if tool_git.returncode == 0 else TOOLS
        original = (Path.home() / 'Desktop/open-backstage/open-backstage-casting').resolve()
        if any(self.root == path or self.root in path.parents or path in self.root.parents for path in (tool_root, original)):
            raise Stop('Use reviewed tooling and a separate provisioned scratch checkout.')
        self.r = runpy.run_path(str(RUNNER))
        self.r['require_checkout'](self.root, committed_only=True)
        self.plan_tip, self.plan_cache = '', []

    @contextmanager
    def main_view(self, tip):
        # The planner and ledger only see committed main. Never switch the
        # working copy that has the ticket in progress.
        if not SHA.fullmatch(tip):
            raise Stop('No confirmed main version. Refresh the dashboard first.')
        parent = Path(tempfile.gettempdir()).resolve()
        if parent == self.root or self.root in parent.parents:
            raise Stop('TMPDIR must be outside the Ralph working copy.')
        with tempfile.TemporaryDirectory(prefix='ralph-dashboard-', dir=parent) as temporary:
            clone = Path(temporary) / 'view'
            self.r['main_sync_git'](self.root, 'clone', '--quiet', '--no-hardlinks', '--no-checkout', '--',
                                    str(self.root), str(clone), timeout=45)
            self.r['main_sync_git'](clone, '-c', 'core.hooksPath=/dev/null', 'switch', '--quiet', '-c', 'ralph-dashboard-view', tip)
            yield clone

    def queue(self, tip):
        if self.plan_tip == tip:
            return self.plan_cache
        with self.main_view(tip) as clone:
            output = require_output(command(['python3', str(RUNNER), 'queue', '--all'], cwd=clone, timeout=45),
                                    'The runner could not evaluate the queue from main.')
        self.plan_cache = queue_rows(output, tip)
        self.plan_tip = tip
        return self.plan_cache

    def prepare_plan(self, request, idea=''):
        """Run only the existing read-only planner, at the version shown on screen."""
        if len(idea) > 2000 or any(not char.isprintable() for char in idea):
            raise Stop('Use one line of plain text, up to 2,000 characters.')
        with view_lock(self.root):
            self.r['main_sync_remote'](self.root)
            tip = request.tip
            cached = self.r['main_sync_git'](self.root, 'rev-parse', '--verify', self.r['SYNC_REF']).strip()
            if not SHA.fullmatch(tip) or cached != tip.encode('ascii'):
                raise Stop('The saved view of main changed. Refresh the dashboard and try again.')
            argv = [sys.executable, str(RUNNER), 'planner']
            if idea.strip():
                argv.extend(['--', idea.strip()])  # text only, never planner options
            with self.main_view(tip) as clone:
                output = require_output(command(argv, cwd=clone, timeout=45),
                                        'Could not create a planning handoff from this version of main.')
            if f'Use committed project context at {tip},' not in output or '\n--- planner prompt ---\n' not in output:
                raise Stop('Could not confirm the planning handoff came from the displayed version of main.')
            return '\n'.join(safe_text(line, limit=2400) for line in output.rstrip().split('\n')
                             if not line.startswith('  Want a draft for this step? '))

    def stopped_edits(self):
        """Read-only checks-only candidate; never certify the worker or recover a lock here."""
        r = self.r
        try:
            r['require_checkout'](self.root)
            branch, head, _, ledger = r['ledger_state'](self.root)
            match = REVIEW.fullmatch(branch.removeprefix('refs/heads/'))
            raw, hidden = r['main_sync_worktree'](self.root)
            if match is None or not raw or hidden:
                return None
            task = match[1].upper()
            report = r['one_pr_receipt'](self.root)
            if report.get('schema') != 1 or report.get('phase') != 'stopped' or report.get('task') != task:
                return None
            if r['another_terminal_wrapper'](self.root):
                return None
            lock = (self.root / r['REPORT']).with_name('writer.lock')
            lock_basis = None
            if os.path.lexists(lock):
                token, identity = r['private_bytes'](lock, 128)
                if (report.get('lock_retained') is not True or not r['TERMINAL_TOKEN'].fullmatch(token)
                        or r['lock_owner_status'](lock, token) != 'exited'):
                    return None
                lock_basis = (identity, hashlib.sha256(token).hexdigest())
            cards = {card[0]: card for card in r['ledger_cards'](ledger)}
            if task not in cards:
                return None
            state, _, scope, _ = r['queue_decision'](self.root, head, cards[task], cards)
            if state != 'PENDING':
                return None
            snap = r['snapshot'](self.root, task, scope)
            expected = {os.fsencode(mode) + b' ' + os.fsencode(path)
                        for path, (mode, _, _) in snap[3].items()}
            if not expected or (snap[0], snap[1], snap[4]) != (branch, head, ledger):
                return None
            if expected != set(filter(None, raw.split(b'\0'))) or r['main_sync_worktree'](self.root) != (raw, hidden):
                return None
            return Action(task, 'verify', (r['diff_fingerprint'](snap), lock_basis, report.get('finished_utc')))
        except (r['Blocked'], OSError, ValueError, subprocess.SubprocessError):
            return None

    def verify_existing(self, selection):
        # Unlike GO this does not use ralph-start.sh or read GitHub. The runner
        # still owns the writer lock and any interactive recovery confirmation.
        with view_lock(self.root, exclusive=True):
            self.r['main_sync_remote'](self.root)
            if selection.mode != 'verify' or self.stopped_edits() != selection:
                raise Stop('Local task, edits or lock changed. Nothing started.')
            return subprocess.run(selection.argv(), cwd=self.root, check=False,
                                  env=dict(os.environ, GIT_OPTIONAL_LOCKS='0', GIT_NO_REPLACE_OBJECTS='1',
                                           GIT_TERMINAL_PROMPT='0')).returncode

    def refresh(self):
        view = View(stamp=datetime.now().strftime('%H:%M:%S'))
        try:
            with view_lock(self.root):
                self.r['main_sync_remote'](self.root)
                branch, head, _, ledger = self.r['ledger_state'](self.root, committed_only=True)
                view.branch = branch.removeprefix('refs/heads/')
                match = REVIEW.fullmatch(view.branch)
                current = match[1].upper() if match else None
                local_writer = self.root / self.r['REPORT'].rsplit('/', 1)[0] / 'writer.lock'
                if os.path.lexists(local_writer):
                    view.verify = self.stopped_edits()
                    view.note = 'Writer lock present; inspect the active or stopped run. GO is off.'
                    return view
                actual = self.r['main_sync_git'](self.root,'ls-remote','--refs','origin','refs/heads/main', timeout=15)
                ref = re.fullmatch(rb'([a-f0-9]{40})\trefs/heads/main\n?', actual)
                if not ref:
                    raise Stop('Could not identify GitHub main.')
                view.tip = ref[1].decode('ascii')
                try:
                    cached = self.r['git'](self.root,'rev-parse','--verify',self.r['SYNC_REF']).strip().decode('ascii')
                except self.r['Blocked']:
                    cached = ''
                if cached != view.tip and self.r['fetch_casting_main'](self.root) != view.tip:
                    raise Stop('GitHub main moved during refresh. Wait for the next poll.')
                view.rows = self.queue(view.tip)
                view.prs = open_reviews(json.loads(require_output(command(['bash',str(TOOLBOX),'dashboard-prs'],
                                    cwd=self.root,timeout=48), 'GitHub PR status unavailable. GO is off.')))
                view.prs_known = True
                raw, hidden = self.r['main_sync_worktree'](self.root)
                verified, landed, ci_pass = False, False, False
                fingerprint = ''
                if current and raw and not hidden and not view.prs:
                    try:
                        card = next((c for c in self.r['ledger_cards'](ledger) if c[0] == current), None)
                        if card:
                            scope = self.r['scope_for'](self.root, card)
                            receipt = self.r['one_pr_receipt'](self.root)
                            if self.r['last_review_matches'](self.root, head, current, scope, receipt):
                                self.r['checked_receipt_count'](self.root, card, scope, receipt)
                                verified = True
                                fingerprint = receipt['verified_diff']
                    except (OSError, ValueError, self.r['Blocked']):
                        pass
                if current and not raw and not hidden and not view.prs:
                    result = command(['python3', str(RUNNER), 'review-landed', current, '--tip', view.tip], cwd=self.root)
                    landed = result.returncode == 0
                next_task = next((task for state, task, _ in view.rows if state == 'NEXT'), None)
                if not view.prs and not raw and not hidden and (view.branch == 'main' or landed):
                    try:
                        result = command(['bash', str(TOOLBOX), 'dashboard-main-ci', view.tip], cwd=self.root, timeout=35)
                        payload = json.loads(result.stdout) if result.returncode == 0 and len(result.stdout) <= MAX_TEXT else None
                    except (ValueError, OSError, subprocess.SubprocessError):
                        payload = None
                    ci_pass, view.ci = main_ci_view(payload, view.tip)
                view.action, view.note = pick_action(prs=view.prs, writer=os.path.lexists(local_writer),
                    hidden=hidden, changes=bool(raw), current=current, verified=verified, landed=landed,
                    next_task=next_task, ci_pass=ci_pass, branch=view.branch)
                if landed:
                    if not ci_pass and next_task:
                        view.note = f'{current} landed; main CI is not green yet. GO is off.'
                    else:
                        view.note = f'{current} landed. ' + view.note
                if not view.action and current and raw and not hidden and not view.prs:
                    view.verify = self.stopped_edits()
                if view.action:
                    self.r['require_checkout'](self.root)
                    if (self.r['ledger_state'](self.root, committed_only=True)[:2] != (branch, head)
                            or self.r['main_sync_worktree'](self.root) != (raw, hidden) or os.path.lexists(local_writer)):
                        raise Stop('Local checkout changed during refresh. Wait for the next poll.')
                    view.action = replace(view.action, basis=(view.tip, branch, head, fingerprint))
        except (Stop, self.r['Blocked'], OSError, subprocess.SubprocessError, ValueError, RuntimeError, StopIteration) as exc:
            view.action = None
            view.verify = None
            view.read_error = True
            view.note = safe_text(exc) if isinstance(exc, Stop) else 'Could not refresh Ralph status. GO is off.'
        return view


def lines(view, *, history=False):
    result = ['RALPH DASHBOARD  |  GitHub / committed campaign ledger',
              f'Main: {view.tip[:12] or "unknown"}   Working branch: {safe_text(view.branch, 60) or "unknown"}   Refreshed: {view.stamp or "--"}',
              safe_text(view.note)]
    if view.verify:
        result.append(f'{view.verify.task}: V verifies existing edits only (no worker or publish).')
    if view.ci:
        result.extend(view.ci)
    result.append('')
    if view.prs:
        labels = {'passing': 'required checks passing; merge not confirmed', 'waiting': 'waiting for PR checks',
                  'failing': 'required check failed', 'unknown': 'required checks unavailable'}
        for pr in view.prs:
            merge = {True:'auto-merge enabled', False:'auto-merge off', None:'auto-merge unknown'}[pr['auto_merge']]
            draft = 'draft; ' if pr['draft'] else ''
            result.append(f'#{pr["number"]}  {pr["branch"]}  {draft}{labels[pr["checks"]]}  |  {merge}')
            result.extend(pr_ci_view(pr))
            result.append(f'  https://github.com/{REPO}/pull/{pr["number"]}')
        result.append('')
    else:
        result.append('Open Ralph PRs: none.' if view.prs_known else 'Open Ralph PRs: not confirmed.')
    result.append('STATUS        TICKET     COMMITTED MAIN LEDGER')
    active = [row for row in view.rows if row[0] != 'DONE']
    done = [row for row in view.rows if row[0] == 'DONE']
    if view.rows and not active:
        result.append('No active tickets.')
    result.extend(f'{state:<13} {task:<10} {label}' for state, task, label in active)
    if done:
        result.append('')
        if history:
            result.append(f'COMPLETED HISTORY ({len(done)}; H hides)')
            result.extend(f'{state:<13} {task:<10} {label}' for state, task, label in done)
        else:
            result.append(f'{len(done)} completed ticket(s) hidden. H shows history.')
    return result


def screen_loop(screen, dashboard, interval, last_action='', prefs=None):
    # No raw console output from worker threads; rendering stays on this thread.
    screen.timeout(200)
    prefs = prefs if prefs is not None else ScreenPrefs()
    updates = SimpleQueue()
    view = View()
    polling = False
    next_at = 0.0
    offset = 0

    def read_view():
        # A malformed response must not wedge the UI or enable GO.
        try:
            updates.put(dashboard.refresh())
        except Exception:
            updates.put(View(note='Unexpected dashboard read error. GO is off.'))

    while True:
        if not polling and time.monotonic() >= next_at:
            polling = True
            threading.Thread(target=read_view, daemon=True).start()
        try:
            view = updates.get_nowait()
            polling = False
            next_at = time.monotonic() + interval
        except Empty:
            pass
        h, w = screen.getmaxyx()
        output = lines(view, history=prefs.history)
        if last_action:
            output.insert(3, last_action)
        fixed = min(4 if last_action else 3, max(0, h-2))
        body = max(1, h-fixed-2)
        details = output[fixed:]
        offset = max(0, min(offset, len(details) - body))
        screen.erase()
        for i, line in enumerate(output[:fixed] + details[offset:offset+body]):
            try:
                screen.addnstr(i, 0, line, max(0, w - 1))
            except curses.error:
                pass
        keys_enabled = h >= 10 and w >= 52 and not polling
        can_go = keys_enabled and view.action
        can_verify = keys_enabled and view.verify
        primary = 'G: GO' if can_go else 'V: verify edits' if can_verify else 'GO off'
        can_plan = keys_enabled and bool(view.tip)
        planner = ' P:Plan' if can_plan else ''
        footer = f'{primary} | H:History{planner} R:Refresh Q:Quit' + (' | refreshing…' if polling else '')
        try:
            screen.addnstr(max(0, h-1), 0, footer, max(0, w-1), curses.A_REVERSE)
        except curses.error:
            pass
        screen.refresh()
        key = screen.getch()
        if key in (ord('q'), ord('Q')):
            return None
        if key in (ord('g'), ord('G')) and can_go:
            return view.action
        if key in (ord('v'), ord('V')) and can_verify:
            return view.verify
        if key in (ord('p'), ord('P')) and can_plan:
            return PlanRequest(view.tip)
        if key in (ord('h'), ord('H')):
            prefs.history = not prefs.history
            offset = 0
        if key in (ord('r'), ord('R')):
            next_at = 0.0
            offset = 0
        if key in (curses.KEY_DOWN, curses.KEY_NPAGE):
            offset += body if key == curses.KEY_NPAGE else 1
        if key in (curses.KEY_UP, curses.KEY_PPAGE):
            offset -= body if key == curses.KEY_PPAGE else 1


def planning_handoff(dashboard, request):
    print('\nPLAN MORE WORK  |  Nothing will be changed or started.\n')
    print('Describe one feature, fix or cleanup in your own words.')
    print('Leave it blank for a suggestion from the project roadmap, if available.')
    try:
        idea = input('Your idea: ')
        print('Preparing the planning prompt …', flush=True)
        print('\n' + dashboard.prepare_plan(request, idea))
        print('\nTo get a draft ticket, copy the prompt above into your planning session.')
        print('Nothing was queued or saved to the project.')
        input('Press Enter to return to the dashboard. ')
    except (KeyboardInterrupt, EOFError):
        print()
        return 'Planning cancelled; no work started.'
    except (Stop, dashboard.r['Blocked'], OSError, ValueError, subprocess.SubprocessError) as exc:
        reason = safe_text(exc) if isinstance(exc, Stop) else 'Could not read the planning files for this version of main.'
        return 'Planner: ' + reason
    return 'Planning prompt shown; no ticket queued.'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--once', action='store_true', help='print one read-only snapshot without opening the TUI')
    parser.add_argument('--history', action='store_true', help='also show completed tickets')
    parser.add_argument('--interval', type=int, default=30, help='seconds between refreshes (10–120)')
    args = parser.parse_args()
    if not 10 <= args.interval <= 120:
        parser.error('--interval must be between 10 and 120 seconds')
    if not args.once and not (sys.stdin.isatty() and sys.stdout.isatty()):
        parser.error('run the interactive dashboard from a terminal, or use --once')
    try:
        dashboard = Dashboard()
        if args.once:
            view = dashboard.refresh()
            print('\n'.join(lines(view, history=args.history)))
            return 1 if view.read_error else 0
        last_action = ''
        prefs = ScreenPrefs(history=args.history)
        while True:
            action = curses.wrapper(screen_loop, dashboard, args.interval, last_action, prefs)
            if action is None:
                return 0
            if isinstance(action, PlanRequest):
                last_action = planning_handoff(dashboard, action)
                continue
            if action.mode == 'verify':
                print(f'Rechecking {action.task} for checks-only verification; no worker or publish.', flush=True)
                try:
                    code = dashboard.verify_existing(action)
                    last_action = f'Last action: {action.task} checks-only exit {code}. See terminal output.'
                except (Stop, dashboard.r['Blocked'], OSError) as exc:
                    reason = safe_text(exc) if isinstance(exc, Stop) else 'Could not confirm the scratch checkout.'
                    last_action = 'V paused: ' + reason
                continue
            # Fresh recheck after leaving curses. The launcher still owns all writes and approval prompts.
            print('Rechecking dashboard status before GO …', flush=True)
            fresh = dashboard.refresh()
            if fresh.action != action:
                last_action = 'GO paused: status changed. Check the refreshed view before pressing G again.'
            else:
                print(f'Handing one {action.mode} action for {action.task} to Ralph. Prompts are unchanged.', flush=True)
                result = subprocess.run(action.argv(), cwd=dashboard.root, check=False)
                last_action = f'Last action: {action.task} launcher exit {result.returncode}. See terminal output.'
    except (Stop, OSError, ValueError, RuntimeError, curses.error, EOFError):
        print('Dashboard could not continue. Check the configured scratch checkout, toolbox and terminal; try --once.', file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130


if __name__ == '__main__':
    raise SystemExit(main())

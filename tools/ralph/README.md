# Ralph: exact legacy web checks and one approval through GitHub merge

Run these scripts from reviewed tooling. Use a **separate, provisioned standalone scratch clone** for DahlCode implementation work. Do not execute the credentialed tooling from a worker branch or mount the tooling checkout, host configuration, home directory, or Podman socket into the worker. Both checkouts can be clones of this repository.

### Set up once on each host/account

1. Use the existing approved toolbox image if it is already built. Otherwise see [GitHub CLI toolbox setup](gh-toolbox/README.md) to build offline from independently verified inputs. This checkout does not contain a CLI binary or an image.
2. Obtain the approved named rootless Podman network for GitHub access and your individual approved GitHub credential, provisioned as a Podman secret. `podman --remote=false network ls --format '{{.Name}}'` can list local names, but a name or its presence does not establish approval or egress. The script does not create networks, auto-select a route, use the default `podman` network, or change repo settings. Use the secret **name**, not its value.
3. From your tooling checkout, save local paths and names once (replace the two sample values):

```bash
bash tools/ralph/ralph-start.sh --configure "/absolute/path/to/prepared-scratch" "approved-network-name"
```

Pass a third argument only for a nondefault Podman secret name (`open-backstage-gh` is the default). The launcher reads `$XDG_CONFIG_HOME/open-backstage-ralph/settings.json`, defaulting to `~/.config/open-backstage-ralph/settings.json`. Only the scratch path, network name, and secret name are stored. The file is private and must remain outside both checkouts. Existing saved toolbox image state is reused. Credentials are never in Git or passed to the worker. `RALPH_CHECKOUT`, `GH_TOOLBOX_NETWORK`, and `GH_TOOLBOX_SECRET` remain explicit per-invocation overrides.

### Run

```bash
bash tools/ralph/ralph-start.sh next
```

To pilot only TASK-027, run `bash tools/ralph/ralph-start.sh --max-tickets 1 TASK-027`. Auto mode checks that the authenticated user is the repository owner or a collaborator with confirmed write access. It only reuses and arms a matching PR opened by that individual; do not share credentials. The GitHub API still decides whether the individual token can perform the action, and existing rules and required checks apply. If the credential cannot read the branch protection needed by this preflight, auto mode stops rather than assuming protection. The toolbox does not require the separate owner Actions workflow.

## Web verification compatibility

The runner recognizes the exact existing scope and verification recipes printed from committed GitHub main `e123c65a0a94` for TASK-027, TASK-028, TASK-030, TASK-033 and TASK-034. It executes typecheck, the locally installed ESLint on every listed file, and fixed Node source assertions. It never hands those legacy shell strings to a shell and never runs `npx` for these recipes. The check receipt binds the exact compiled profile to the verified diff. It refuses unrecognized shell recipes, even for those ticket IDs. No ticket renumbering or verification/acceptance field rewrite is needed.

TASK-027 preserves the stricter automated `dark:bg-` requirement in all seven files, even though its prose mentions `dark:text-` as an alternative. Source assertions are not browser tests. Check the family mailbox in light and dark, and staff mailbox appearance, permissions, compose and attachment behavior before accepting. The GitHub auto-merge and review behavior are otherwise unchanged. Use `next` after the one-ticket pilot to take the next eligible card.

TASK-029 is intentionally not enabled: confirm existing implementation against the card before reconciling or rerunning it. TASK-048–051 still need a separate Apple verification/publish profile; this bundle does not change web write scope, GitHub path permissions, cards, or project source.

## Check main CI before a new ticket

Before creating a review branch or starting a new worker (including in `--browser` mode), Ralph reads the existing result of `CI / verify` from `.github/workflows/ci.yml` for a **push to `main` at the exact fetched SHA**. It uses the newest matching run and attempt, not an older green run or a PR check. If the check is missing, unreadable, incomplete, or non-green, Ralph stops without starting a ticket. It prints a run link when available. Once GitHub reports `verify` successful, retry the same launcher command. No CI job is dispatched, no full local suite is run, and required PR checks and approval behavior are unchanged. This requires access to read GitHub Actions results using the saved toolbox credential.

To check the baseline without selecting or starting a ticket:

```bash
bash tools/ralph/ralph-start.sh --check-main-ci
```

The standalone check refreshes the `origin/main` tracking ref but does not change the worktree, start CI or a worker, or publish anything. `--plan` remains a ticket preview and does not read CI results. Resuming a saved review or publication is unchanged. Run `python3 tools/ralph/tests/test_main_ci_gate.py` for offline response-validation tests.

## Verify preserved edits after a stopped worker

Opt in when starting a new ticket:

```bash
bash tools/ralph/ralph-start.sh --verify-on-stop --max-tickets 1 next
```

Ralph inspects the working tree after a worker stops. If there is a stable, nonempty, unstaged, in-scope diff on the same branch, HEAD and ledger, Ralph can run the same independent checks without another model prompt. Eligibility is intentionally narrow: a correlated worker reports ready and exits 1 with only ordinary or ambiguous tool errors, a recognized reporting/lookup failure, a recognized launcher deadline without pending tools, or clean exhaustion of the turn budget. Denial events, provider/status errors, pending tools, mismatched sessions, extra paths, or hidden index flags stop recovery. No permission rule is changed and no failed tool call is replayed.

If the original project container is still running, Ralph checks the session identity and asks you to type `recover` before interrupting its sessions. It pins the diff and lock across the restart, then runs the existing verification against those same edits. A passing result keeps the worker stop visible and returns to the usual approval prompt; it does not commit, push, merge, or change GitHub checks automatically. Existing verification receipts can still be published without rerunning their worker or checks. Run `python3 tools/ralph/tests/test_verify_on_stop.py` for the offline fixtures.

## What the one keypress does

1. From the provisioned scratch checkout, Ralph selects the next eligible ledger card from fetched `main`, runs the worker if needed, and independently executes the supported ticket checks. An existing exact verified receipt is reused.
2. Review the implementation diff, the passing checks and the manual acceptance criteria. If the pager opens, `q` exits the pager and exposes the approval prompt. Enter attests acceptance and authorizes commit, push, PR creation, and an auto-merge request for that reviewed tip. Any other key declines without new commits, push, PR or merge request. Old push-only approval does not silently carry over into consent to merge.
3. The toolbox creates or reuses the same-repository PR into `main`, checks that its head SHA and changed files match the reviewed package, and asks GitHub to merge when ready. It does not submit a GitHub review, approve its own PR, change a ruleset, or use admin bypass. Configured and visible required CI checks must be verified. GitHub continues to enforce its merge requirements and can merge immediately when they already pass. The SHA check binds the request, not any future changes someone else pushes to a queued branch. Do not update an armed review branch; if its head changes, inspect/disarm and re-review it through the normal workflow.
4. Ralph waits for the exact code and ledger close on `main`, then starts the next eligible ticket with a separate approval prompt. Ctrl-C or a wait timeout stops local polling; it does not cancel GitHub auto-merge. If a PR handoff fails after push, rerun `next` to reuse the saved authorization and an existing matching PR. It stops on a different SHA, file list, or failed check rather than trying a different merge path.

Options: `--plan next` does not start the worker or call the GitHub toolbox; `--max-tickets 1` limits the run to one publication cycle (default 5); `--wait-seconds 0` checks landing once without waiting (default 600 seconds); `--browser` explicitly retains the previous push-only/browser mode. An explicit `TASK-ID` requests the first ticket. A matching web profile fixes only verification eligibility. Duplicate, dependency, scope, receipt, and GitHub gates still apply.

For read-only toolbox diagnostics if needed:

```bash
bash tools/ralph/gh-toolbox/gh-box.sh auto-ready
```

Run from a local terminal with the provisioned scratch checkout, not from a piped command or alongside another writer. The original checkout and installed scripts are preserved. Propose updates under `tools/ralph/` in a normal, separately reviewed tooling pull request, not a Ralph application-ticket run.

### Diagnosing a live tool failure that is absent from the saved session

For a bounded diagnostic worker run, invoke the runner by its absolute path from the scratch checkout with an explicit task ID and `--live-error-hints`, for example `python3 "$RUNNER" TASK-027 --max-turns 6 --live-error-hints` (`RUNNER` is the tooling checkout's `tools/ralph/ralphcode-one-pr-flow.py`). The flag requires a local terminal and cannot be combined with publishing, committing, or read-only modes. It shows only fixed wording hints, not excerpts of commands or raw error text. Hints do not establish policy denial, change eligibility, or authorize retries.

The first live tool failure is checkpointed immediately in the private wrapper report, using allowlisted tool, state, event number, and structured codes. Use `python3 "$RUNNER" TASK-027 --inspect-last --tool-errors` to compare it with the saved export; a checkpoint can still be read when the export is unavailable. This change cannot reconstruct a missing error from an earlier run. No permissions, lock recovery rules, or worker budgets are changed.

Run `python3 tools/ralph/tests/test_live_tool_failure.py` from the tooling checkout for the offline regression. It uses a synthetic stream and saved-session fixture, not DahlCode, a model, or GitHub.

## Optional terminal dashboard

From the reviewed tooling checkout, run:

```bash
python3 tools/ralph/ralph-dashboard.py --once   # read-only smoke test
python3 tools/ralph/ralph-dashboard.py         # interactive
```

The dashboard refreshes every 30 seconds (adjust with `--interval 10` through `--interval 120`). It shows the committed ledger on fetched `main`, the next eligible ticket, and required-check/auto-merge status for open same-repository Ralph PRs into `main`. A green PR row does not confirm a merge: for the active review branch, the existing landing check must confirm the code and ledger close on `main` before GO can start another ticket.

Use **G** to hand one eligible action to the existing launcher, **R** to refresh, arrow keys to scroll, and **Q** to quit. The dashboard checks again before GO and exits the screen while Ralph runs in the foreground, then returns automatically. It never starts work while waiting, cancels jobs on its own, clears locks on its own, or supplies answers to approval prompts. If a current review has no open PR and no confirmed landing, inspect its receipt or resume with the usual CLI. Unverified edits, a busy checkout, missing CI, and unverified GitHub status disable GO.

The poll uses the saved scratch path and GitHub toolbox configuration. It can refresh `origin/main` and create a disposable local checkout of the fetched commit for the ledger; it does not change the current checkout or dispatch CI. The read-only PR lookup shows at most four matching open Ralph PRs; if the listing is incomplete, use GitHub directly. `--once` exits with an error if it cannot establish the main snapshot or open PR listing. Open PRs, unavailable individual checks, and non-ready tasks remain visible statuses, not exit errors.

The GitHub section separates **waiting for PR checks** from **landed; main CI is not green yet**. When GitHub supplies a start time and a link, the PR section shows timing for one relevant required check, not the whole PR. If check metadata is absent, use the PR link. The main section shows the latest push run for the exact main commit; elapsed time is from the reported queue/run start, or the `verify` job's duration after completion. Missing timestamps are omitted, not estimated. These are read-only observations: workflow triggers, required checks, auto-merge, and the launcher's independent CI/approval checks are unchanged.

If a run stopped on the checked-out review branch with scoped unstaged edits, **V** can offer **Verify existing edits** using the existing `--review-existing` command. The dashboard rechecks the same local diff before running. For a retained lock it must recognize a stopped report and an exited terminal owner; the runner still asks for `recover` before touching the lock or interrupting sessions in the project container. Never use this as a substitute for checking that those sessions can be interrupted. V does not run a model, replay a worker tool, stage, commit or publish. A successful check creates the normal receipt; review and approval are a separate **G** action. An open PR with no local work to recover does not offer **V**; follow the PR/check link instead.

**H — History** shows or hides completed tickets; they are hidden by default. Landed tickets that still need a ledger update remain visible. This is a display filter only: no cards are moved, deleted, or changed. Use `--once --history` to include the completed list in a plain-text snapshot.

**P — Plan more work** asks for one idea in plain language (or a blank line to look at the roadmap). It prints a planning prompt based on the version of `main` shown in the dashboard. Copy that prompt into an approved planning session to ask for a draft ticket. This screen does not invoke a model, start a worker, save a draft to the project, or add a ticket to the queue. Review any proposed ticket and add it to `docs/CAMPAIGN_LEDGER.md` through the normal pull-request workflow. The planning view reads a temporary copy of committed files; it never switches or edits the Ralph working copy.

#!/usr/bin/env bash
# Open Backstage Casting scratch workflow: plan, verify, review, and advance.
set -euo pipefail
umask 077

usage() {
  cat <<'TEXT'
Usage: bash ralph-start.sh [--plan] [--browser] [--verify-on-stop] [--max-tickets 1..5] [--wait-seconds 0..3600] [next|TASK-ID]
   or: bash ralph-start.sh --configure SCRATCH_CHECKOUT APPROVED_NETWORK [PODMAN_SECRET_NAME]
   or: bash ralph-start.sh --check-main-ci
Default: next, up to five review/push cycles, wait up to 600 seconds per PR.
Uses the repository runner and your locally configured Casting scratch checkout.
Set RALPH_CHECKOUT only to point to another approved standalone scratch clone.
--plan only previews from fetched main. No worker, branch switch, or push.
--check-main-ci fetches main and reads its existing CI / verify; starts no ticket.
New tickets require a green CI / verify on the exact fetched main commit.
--verify-on-stop can check scoped edits after an eligible worker stop. It asks
before restarting a running project container; publishing still needs approval.
Enter confirms acceptance, commit/push, PR creation, and GitHub auto-merge.
Any other key cancels. GitHub checks and independent reviews still apply.
--browser instead leaves PR creation and merge to you. Auto mode uses the
saved approved network, existing toolbox image, and your own Podman secret.
A new ticket starts only after its predecessor's code and close land on main.
TEXT
}
die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
bundle=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
local_config="$bundle/host-config.py"
if [[ ${1:-} == --configure ]]; then
  shift
  [[ $# == 2 || $# == 3 ]] || die 'Use --configure SCRATCH_CHECKOUT APPROVED_NETWORK [PODMAN_SECRET_NAME].'
  exec python3 "$local_config" set "$@"
fi
plan_only=0
check_main_ci_only=0
if [[ ${1:-} == --check-main-ci ]]; then
  (( $# == 1 )) || die '--check-main-ci is a standalone read-only command.'
  check_main_ci_only=1
  shift
fi
auto_pr=1
verify_on_stop=0
max_tickets=5
wait_seconds=600
requested=''
while (( $# )); do
  case $1 in
    -h|--help) usage; exit 0 ;;
    --plan) plan_only=1; shift ;;
    --browser) auto_pr=0; shift ;;
    --verify-on-stop) verify_on_stop=1; shift ;;
    --max-tickets)
      [[ ${2:-} =~ ^[1-5]$ ]] || die 'Use --max-tickets 1 through 5.'
      max_tickets=$2; shift 2 ;;
    --wait-seconds)
      [[ ${2:-} =~ ^(0|[1-9][0-9]{0,3})$ && ${2:-0} -le 3600 ]] || die 'Use --wait-seconds 0 through 3600.'
      wait_seconds=$2; shift 2 ;;
    next|TASK-*)
      [[ -z $requested ]] || die 'Give at most one ticket selector.'
      requested=$1; shift ;;
    *) die 'Unknown argument. Use --help.' ;;
  esac
done
requested=${requested:-next}
(( ! plan_only || ! verify_on_stop )) || die '--verify-on-stop is for a live ticket, not --plan.'
[[ $requested == next || $requested =~ ^TASK-[0-9]{3,5}$ ]] || die 'Use next or a TASK-ID.'
if (( ! plan_only && ! check_main_ci_only )); then
  [[ -t 0 && -t 1 ]] || die 'Use a local interactive terminal; no worker started.'
fi
runner="$bundle/ralphcode-one-pr-flow.py"
toolbox="$bundle/gh-toolbox/gh-box.sh"
for file in "$runner" "$toolbox" "$local_config" "$bundle/gh-toolbox/gh-ralph-pr.py"; do
  [[ -f $file && ! -L $file ]] || die 'Use the intact reviewed tooling directory.'
done
[[ ! -L $bundle/gh-toolbox ]] || die 'The toolbox directory cannot be a symlink.'
for var in GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY \
           GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE GIT_CONFIG GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS; do
  [[ ! -v $var ]] || die "Unset $var before starting this workflow."
done
export GIT_OPTIONAL_LOCKS=0 GIT_NO_REPLACE_OBJECTS=1 GIT_TERMINAL_PROMPT=0
checkout=${RALPH_CHECKOUT:-}
if [[ -z $checkout ]]; then checkout=$(python3 "$local_config" get checkout) || exit $?; fi
tooling=$(git -C "$bundle" rev-parse --show-toplevel 2>/dev/null) || tooling=$bundle
tooling=$(cd -- "$tooling" && pwd -P)
cd -- "$checkout" || die 'Scratch checkout not found.'
checkout=$(pwd -P)
[[ $checkout != "$tooling" && $checkout != "$tooling/"* && $tooling != "$checkout/"* ]] ||
  die 'Run the reviewed tooling from a separate checkout, not the worker scratch checkout.'
original="$HOME/Desktop/open-backstage/open-backstage-casting"
if [[ -d $original ]]; then
  original=$(cd -- "$original" && pwd -P)
  [[ $checkout != "$original" && $checkout != "$original/"* && $original != "$checkout/"* ]] ||
    die 'The original checkout is protected. Use the provisioned scratch clone.'
fi
repo='ajfitzh/open-backstage-casting'
git_safe() { git --no-pager -c core.fsmonitor=false -c submodule.recurse=false "$@"; }
[[ -d .git && ! -L .git && $(git_safe rev-parse --show-toplevel) == "$checkout" ]] ||
  die 'Expected a standalone scratch clone, not a linked worktree or subdirectory.'
# Same launcher lock as the earlier version; the Python runner also keeps its
# own per-ticket writer lock. Don't run a TUI/editor as a concurrent writer.
exec 9<.git
flock -n 9 || die 'Another ralph-start is already active in this checkout.'
check_remote() {
  local fetch_url push_url
  fetch_url=$(git_safe remote get-url --all origin) || die 'Missing Casting origin.'
  push_url=$(git_safe remote get-url --push --all origin) || die 'Missing Casting push URL.'
  [[ $push_url == "$fetch_url" ]] || die 'Fetch and push must use the same Casting origin.'
  case $fetch_url in
    "https://github.com/$repo"|"https://github.com/$repo.git"|"git@github.com:$repo"|"git@github.com:$repo.git"|"ssh://git@github.com/$repo"|"ssh://git@github.com/$repo.git") ;;
    *) die 'Unexpected fetch or push remote.' ;;
  esac
}
check_remote

idle() {
  local path index
  for path in .git/index.lock .git/MERGE_HEAD .git/CHERRY_PICK_HEAD .git/REVERT_HEAD \
              .git/rebase-merge .git/rebase-apply .git/sequencer .git/BISECT_START \
              .git/info/grafts .git/dahlcode-ralph-batch/writer.lock; do
    [[ ! -e $path && ! -L $path ]] || die "Active operation or retained lock ($path). Left untouched."
  done
  index=$(git_safe ls-files -v) || die 'Could not inspect index flags.'
  if grep -Eq '^[a-zS] ' <<< "$index"; then die 'Hidden index flags. Nothing switched.'; fi
}
read_status() {
  scratch_status=$(git_safe status --porcelain --untracked-files=all --ignore-submodules=none) ||
    die 'Could not establish scratch status.'
}
clean() {
  idle; read_status
  [[ -z $scratch_status ]] || die 'Scratch checkout has local changes. Nothing switched.'
}
fetch_main() {
  check_remote
  git_safe fetch --no-tags --no-recurse-submodules --no-write-fetch-head --no-prune --no-prune-tags \
    --refmap= origin 'refs/heads/main:refs/remotes/origin/main' || die 'Could not fetch GitHub main.'
  tip=$(git_safe rev-parse --verify 'refs/remotes/origin/main^{commit}') || die 'Cannot pin fetched main.'
}

require_main_ci() {
  bash "$toolbox" main-ci "$1" || die 'Main CI preflight did not pass. No new ticket started.'
}
if (( check_main_ci_only )); then
  fetch_main
  require_main_ci "$tip"
  main_row=$(git_safe ls-remote --refs origin refs/heads/main) || die 'Could not recheck the main ref.'
  [[ $main_row == "$tip"$'\trefs/heads/main' ]] || die 'GitHub main moved during CI preflight; run the check again.'
  exit 0
fi

probe=''
trap 'if [[ -n $probe ]]; then rm -rf -- "$probe"; fi' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
predecessor=''
toolbox_ready=0
require_toolbox() {
  if (( auto_pr && ! toolbox_ready )); then
    bash "$toolbox" auto-ready || die 'GitHub auto-merge preflight failed. No new worker or approval started.'
    toolbox_ready=1
  fi
}
start_ticket() {
  local request=$1 start_head start_branch report branch local_review remote_state main_row
  clean
  start_head=$(git_safe rev-parse HEAD)
  start_branch=$(git_safe branch --show-current)
  [[ -n $start_branch ]] || die 'Scratch checkout is detached.'
  fetch_main
  if [[ -n $predecessor ]]; then
    python3 "$runner" review-landed "$predecessor" --tip "$tip" ||
      die 'The latest fetched base no longer confirms the predecessor. No new ticket started.'
  fi
  printf 'Preflight at fetched GitHub main %s\n' "${tip:0:12}"
  probe=$(mktemp -d)
  git_safe clone --quiet --no-hardlinks --no-checkout -- "$checkout" "$probe/checkout"
  git_safe -C "$probe/checkout" -c core.hooksPath=/dev/null switch --quiet -c ralph-preflight "$tip"
  if ! report=$(cd "$probe/checkout" && python3 "$runner" "$request" --max-turns 6 --plan 2>&1); then
    printf '%s\n' "$report"
    die 'Ralph rejected the ticket. No new worker or branch.'
  fi
  rm -rf -- "$probe"; probe=''
  printf '%s\n' "$report"
  if [[ $request == next ]] && grep -Fxq 'No eligible pending Ralph ticket. No worker started.' <<< "$report"; then
    printf 'Queue stopped: no eligible pending ticket.\n'
    exit 0
  fi
  id=$(sed -nE 's/^(TASK-[0-9]{3,5}): selected from the committed campaign ledger\.$/\1/p' <<< "$report")
  if [[ ! $id =~ ^TASK-[0-9]{3,5}$ ]] || ! grep -Fxq 'Plan only. No container started or model prompt sent.' <<< "$report"; then
    die 'No single runnable card confirmed. No worker started.'
  fi
  [[ $request == next || $request == "$id" ]] || die 'Preflight selected a different ticket.'
  branch="review/${id,,}"
  if (( plan_only )); then
    printf 'Ready to start %s on %s. No branch created.\n' "$id" "$branch"
    return 0
  fi
  local_review=$(git_safe for-each-ref --format='%(refname:short)' refs/heads/review | \
    awk -v branch="$branch" '$0 == branch || index($0, branch "-") == 1')
  [[ -z $local_review ]] || die "A local review branch already exists for $id. Inspect it instead of restarting."
  require_toolbox
  require_main_ci "$tip"
  check_remote
  remote_state=$(git_safe ls-remote --refs origin refs/heads/main "refs/heads/$branch" "refs/heads/$branch-*") ||
    die 'Could not check the remote main and review refs.'
  main_row="$tip"$'\trefs/heads/main'
  grep -Fxq -- "$main_row" <<< "$remote_state" || die 'GitHub main moved during CI preflight. No new ticket started.'
  [[ $remote_state == "$main_row" ]] || die "A remote review branch already exists for $id. Check its PR."
  clean
  [[ $(git_safe rev-parse HEAD) == "$start_head" && $(git_safe branch --show-current) == "$start_branch" && \
     $(git_safe rev-parse refs/remotes/origin/main) == "$tip" ]] || die 'Checkout or fetched base changed during preflight.'
  git_safe -c core.hooksPath=/dev/null switch --no-overwrite-ignore -c "$branch" "$tip"
  clean
  [[ $(git_safe rev-parse HEAD) == "$tip" && $(git_safe branch --show-current) == "$branch" ]] ||
    die 'Review branch does not match the selected base.'
  local worker=()
  if (( verify_on_stop )); then worker+=(--verify-on-stop); fi
  python3 "$runner" "$id" --max-turns 6 "${worker[@]}" || die 'Worker or verification stopped. Existing edits were not discarded.'
}

wait_until_landed() {
  local task=$1 rc remaining delay end=$((SECONDS + wait_seconds))
  if (( auto_pr )); then
    printf '%s: checking main for up to %s seconds (Ctrl-C stops waiting, not GitHub auto-merge).\n' "$task" "$wait_seconds"
  else
    printf '%s: open and merge the PR in your browser. Checking main for up to %s seconds (Ctrl-C stops waiting).\n' "$task" "$wait_seconds"
  fi
  while :; do
    clean
    if python3 "$runner" review-landed "$task"; then return 0; else rc=$?; fi
    (( rc == 3 )) || die 'Cannot verify the landing. No next ticket started.'
    remaining=$((end - SECONDS))
    if (( remaining <= 0 )); then
      printf 'PAUSED: %s landing not confirmed. Rerun this command with next after it lands. No next ticket started.\n' "$task"
      exit 0
    fi
    delay=15
    if (( remaining < delay )); then delay=$remaining; fi
    sleep "$delay"
  done
}

default_branch=$(git_safe branch --show-current)
[[ -n $default_branch ]] || die 'Scratch checkout is detached.'
if (( plan_only )); then start_ticket "$requested"; exit 0; fi
idle; read_status
id=''
if [[ $default_branch =~ ^review/(task-[0-9]{3,5})(-[a-z0-9][a-z0-9-]{0,55})?$ ]]; then
  current=${BASH_REMATCH[1]^^}
  rc=3
  if [[ -z $scratch_status ]]; then
    if python3 "$runner" review-landed "$current"; then rc=0; else rc=$?; fi
    (( rc == 0 || rc == 3 )) || die 'Cannot establish the current review state. Nothing switched.'
  fi
  if (( rc == 0 )); then
    predecessor=$current
    if [[ $requested == "$current" ]]; then exit 0; fi
  else
    [[ $requested == next || $requested == "$current" ]] || die "Finish or inspect $current before starting $requested."
    id=$current
  fi
else
  [[ -z $scratch_status ]] || die 'Local edits outside a matching review branch. Nothing switched.'
fi

for ((count=1; count<=max_tickets; count++)); do
  if [[ -z $id ]]; then start_ticket "$requested"; fi
  idle
  # The guarded publisher validates the receipt, shows the complete diff, and
  # rechecks the pinned review/remote after approval. Never feed it input.
  if (( auto_pr )); then
    require_toolbox
    python3 "$runner" publish-review "$id" --enter --auto-pr || exit $?
    target=$(python3 "$runner" pr-target "$id") || die 'Could not establish the exact authorized PR target.'
    bash "$toolbox" ralph-pr <<< "$target" || die 'PR handoff not confirmed. Pushed work is preserved; rerun next to resume without a duplicate push.'
  else
    python3 "$runner" publish-review "$id" --enter || exit $?
  fi
  if (( count == max_tickets )); then
    printf 'Run limit reached (%s). Rerun with next to resume the review or advance after merge.\n' "$max_tickets"
    break
  fi
  wait_until_landed "$id"
  predecessor=$id
  requested=next
  id=''
done

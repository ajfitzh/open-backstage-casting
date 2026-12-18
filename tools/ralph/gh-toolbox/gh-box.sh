#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly repo=ajfitzh/open-backstage-casting
state=${XDG_STATE_HOME:-$HOME/.local/state}/open-backstage-gh-toolbox
pod=(podman --remote=false)
common=(--rm --pull=never --read-only --image-volume=ignore --cap-drop=ALL
        --security-opt=no-new-privileges --http-proxy=false --user 65532:65532
        --read-only-tmpfs=false --tmpfs "/tmp:rw,nodev,nosuid,noexec,mode=1777,size=16m"
        --entrypoint /usr/local/bin/gh --workdir / --env HOME=/tmp
        --env GH_CONFIG_DIR=/tmp/gh --env GH_HOST=github.com --env GH_PROMPT_DISABLED=1
        --env GH_NO_UPDATE_NOTIFIER=1 --env GH_NO_EXTENSION_UPDATE_NOTIFIER=1
        --env GH_TELEMETRY=0 --env NO_COLOR=1)

die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
usage() {
  cat <<'TEXT'
Usage: ./gh-box.sh COMMAND [ARGUMENTS]
  build BASE@sha256:DIGEST GH_LINUX_TARBALL ARCHIVE_SHA256
  version                         Offline, no credentials
  repo                            Inspect whether repo auto-merge is allowed
  auto-ready                     Read-only repo/auth/required-check preflight
  main-ci FULL_MAIN_SHA          Read the existing CI / verify result for this main SHA
  dashboard-prs                   Read-only JSON: open Ralph PRs and required-check states
  dashboard-main-ci FULL_MAIN_SHA  Read-only JSON: exact main CI result and timing
  ralph-pr                        Create/reuse and arm the exact Ralph PR target from stdin
  checks PR_NUMBER                Show the PR's required checks
  enable-auto-merge               One-time repo setting; asks for confirmation
  auto-merge PR_NUMBER FULL_SHA   Confirm acceptance and authorize one PR
  disable-auto PR_NUMBER          Disarm one same-repo review PR

GitHub commands use the network and secret name saved by ../ralph-start.sh
--configure. GH_TOOLBOX_NETWORK and GH_TOOLBOX_SECRET remain explicit overrides.
No network or secret is needed for build or version.
TEXT
}

local_podman() {
  [[ $(id -u) != 0 ]] || die 'Use your ordinary user, not sudo or root.'
  command -v podman >/dev/null || die 'Local Podman is not installed.'
  [[ $("${pod[@]}" info --format '{{.Host.Security.Rootless}}') == true ]] ||
    die 'Local rootless Podman could not be confirmed.'
}

image_id() {
  local image
  [[ -r "$state/image-id" ]] || die 'Build the toolbox first.'
  image=$(<"$state/image-id")
  [[ $image =~ ^sha256:[0-9a-f]{64}$ ]] || die 'Invalid recorded toolbox image ID.'
  "${pod[@]}" image exists "$image" || die 'Recorded toolbox image is no longer local.'
  printf '%s\n' "$image"
}

build() (
  local base=$1 archive=$2 sum=${3,,} here context image
  [[ $base =~ ^[a-zA-Z0-9][a-zA-Z0-9._:/-]+@sha256:[0-9a-f]{64}$ ]] ||
    die 'Supply the approved base as an image reference pinned by sha256 digest.'
  [[ $sum =~ ^[0-9a-f]{64}$ ]] || die 'Supply the verified release archive SHA-256.'
  [[ -f $archive && ! -L $archive ]] || die 'Supply a regular local release archive.'
  "${pod[@]}" image exists "$base" || die 'The approved base image must already be loaded locally; no pull attempted.'
  here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
  context=$(mktemp -d)
  trap 'rm -rf -- "$context"' EXIT
  install -m 600 -- "$here/Containerfile" "$context/Containerfile"
  python3 - "$archive" "$sum" "$context/gh" <<'PY'
import hashlib
import os
import platform
import re
import stat
import sys
import tarfile
from pathlib import Path

archive, expected, target = sys.argv[1:]
arch = {"x86_64": ("amd64", 62), "aarch64": ("arm64", 183)}.get(platform.machine())
if arch is None:
    raise SystemExit("STOP: This toolbox build supports Linux amd64 and arm64.")
try:
    fd = os.open(archive, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as raw:
        st = os.fstat(raw.fileno())
        if not stat.S_ISREG(st.st_mode) or not 0 < st.st_size < 100 * 1024**2:
            raise ValueError("Expected a bounded regular release archive.")
        digest = hashlib.sha256()
        for chunk in iter(lambda: raw.read(1024**2), b""):
            digest.update(chunk)
        if digest.hexdigest() != expected:
            raise ValueError("Release archive checksum mismatch.")
        raw.seek(0)
        pattern = rf"gh_[0-9]+\.[0-9]+\.[0-9]+_linux_{arch[0]}/bin/gh"
        binary = None
        with tarfile.open(fileobj=raw, mode="r|gz") as release:
            total = 0
            for i, item in enumerate(release, 1):
                total += max(0, item.size)
                if i > 4096 or total > 200 * 1024**2:
                    raise ValueError("Release archive exceeds expected member limits.")
                if not re.fullmatch(pattern, item.name):
                    continue
                if binary is not None or not item.isfile() or not 20 <= item.size <= 100 * 1024**2:
                    raise ValueError("Expected exactly one regular gh executable for this host.")
                stream = release.extractfile(item)
                if stream is None:
                    raise ValueError("Could not read the executable.")
                with stream:
                    binary = stream.read()
                if len(binary) != item.size:
                    raise ValueError("Truncated executable.")
        if (binary is None or binary[:6] != b"\x7fELF\x02\x01"
                or int.from_bytes(binary[18:20], "little") != arch[1]):
            raise ValueError("No matching 64-bit Linux gh executable found.")
        Path(target).write_bytes(binary)
        os.chmod(target, 0o755)
except (OSError, ValueError, tarfile.TarError) as exc:
    raise SystemExit(f"STOP: {exc}") from None
PY
  "${pod[@]}" build --pull=never --network=none --build-arg "BASE_IMAGE=$base" \
    --iidfile "$context/image-id" --file "$context/Containerfile" "$context"
  image=$(<"$context/image-id")
  [[ $image =~ ^(sha256:)?[0-9a-f]{64}$ ]] || die 'Podman did not report a valid image ID.'
  image=sha256:${image#sha256:}
  "${pod[@]}" run "${common[@]}" --network=none "$image" --version
  mkdir -p -- "$state"
  local pending
  pending=$(mktemp "$state/.image-id.XXXXXXXX")
  printf '%s\n' "$image" >"$pending"
  mv -fT -- "$pending" "$state/image-id"
  printf 'Toolbox image selected: %s\n' "$image"
)

prepare_github() {
  local network=${GH_TOOLBOX_NETWORK:-} secret=${GH_TOOLBOX_SECRET:-} here
  here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
  if [[ -z $network ]]; then network=$(python3 "$here/../host-config.py" get network) || exit $?; fi
  if [[ -z $secret ]]; then secret=$(python3 "$here/../host-config.py" get secret-name) || exit $?; fi
  [[ $network =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$ ]] ||
    die 'Set GH_TOOLBOX_NETWORK to an approved, existing Podman network name.'
  case ${network,,} in host|none|private|pasta|slirp4netns|bridge|container|ns|default|podman)
    die 'Use an explicit approved named network, not a network mode.' ;;
  esac
  [[ $secret =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$ && ! ${secret,,} =~ ^(gh[pousr]_|github_pat_) ]] ||
    die 'Supply the approved Podman secret name, not the credential.'
  "${pod[@]}" network exists "$network" || die 'Approved named network not found locally; no network created.'
  "${pod[@]}" secret inspect "$secret" >/dev/null || die 'Approved Podman secret not found. Do not paste a token here.'
  box_image=$(image_id)
  online=("--network=$network" --secret "$secret,type=env,target=GH_TOKEN")
}

gh_net() { "${pod[@]}" run "${common[@]}" "${online[@]}" "$box_image" "$@"; }
pr_number() { [[ $1 =~ ^[1-9][0-9]{0,9}$ ]] || die 'Expected a positive PR number.'; }
confirm() {
  local answer
  [[ -t 0 && -t 2 ]] || die 'This operation requires your interactive confirmation.'
  printf 'Type "%s" to proceed: ' "$1" >&2
  IFS= read -r answer || return 1
  [[ $answer == "$1" ]]
}

match_pr() {
  gh_net pr view "$1" --repo "$repo" --json state,isDraft,isCrossRepository,baseRefName,headRefName,headRefOid |
    python3 -c '
import json, re, sys
p=json.load(sys.stdin)
if (p.get("state") != "OPEN" or p.get("isDraft") is not False or p.get("isCrossRepository") is not False
        or p.get("baseRefName") != "main"
        or not re.fullmatch(r"review/task-[0-9]{3,5}(?:-[a-z0-9][a-z0-9-]{0,55})?", p.get("headRefName", ""))
        or (sys.argv[1] and p.get("headRefOid") != sys.argv[1])):
    sys.exit("STOP: Expected an open, ready, same-repository Ralph review PR into main at the reviewed SHA.")
' "$2"
}

require_checks() {
  local json rc=0
  json=$(gh_net pr checks "$1" --repo "$repo" --required --json name,bucket) || rc=$?
  [[ $rc == 0 || $rc == 8 ]] || die 'Could not confirm required checks or a required check failed.'
  printf '%s\n' "$json" | python3 -c '
import json, sys
rows=json.load(sys.stdin)
if (not isinstance(rows,list) or not rows or any(not isinstance(r,dict) or not r.get("name")
        or r.get("bucket") not in {"pass", "pending"} for r in rows)):
    sys.exit("STOP: Need at least one visible required check, with each check passing or pending. Inspect main protection and the PR.")
print(f"Required checks observed: {len(rows)} (passing or pending). GitHub enforces the final merge requirements.")
'
}

op=${1:-help}
if (( $# )); then shift; fi
case $op in
  help|-h|--help) usage; exit 0 ;;
  build) [[ $# == 3 ]] || die 'Usage: build BASE@sha256:DIGEST GH_LINUX_TARBALL ARCHIVE_SHA256' ;;
  version|repo|enable-auto-merge|auto-ready|ralph-pr|dashboard-prs) [[ $# == 0 ]] || die "$op takes no arguments." ;;
  main-ci|dashboard-main-ci) [[ $# == 1 && $1 =~ ^[0-9a-f]{40}$ ]] || die "Usage: $op FULL_MAIN_SHA" ;;
  checks|disable-auto) [[ $# == 1 ]] || die "$op needs one PR number."; pr_number "$1" ;;
  auto-merge) [[ $# == 2 ]] || die 'Usage: auto-merge PR_NUMBER FULL_REVIEWED_HEAD_SHA'; pr_number "$1";
    [[ $2 =~ ^[0-9a-f]{40}$ ]] || die 'Use the full reviewed 40-character GitHub head SHA.' ;;
  *) die 'Unknown operation; see --help. No raw gh passthrough.' ;;
esac
local_podman
case $op in
  build) build "$@"; exit ;;
  version) image=$(image_id); exec "${pod[@]}" run "${common[@]}" --network=none "$image" --version ;;
esac
prepare_github
case $op in
  auto-ready|ralph-pr|main-ci|dashboard-main-ci|dashboard-prs)
    here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
    case $op in
      auto-ready) bridge=(ready) ;;
      ralph-pr) bridge=(publish) ;;
      main-ci|dashboard-main-ci) bridge=("$op" "$1") ;;
      dashboard-prs) bridge=(dashboard-prs) ;;
    esac
    exec python3 "$here/gh-ralph-pr.py" "${bridge[@]}" -- "${pod[@]}" run "${common[@]}" "${online[@]}" "$box_image" ;;
  repo) gh_net api --hostname github.com "repos/$repo" --jq '{full_name, allow_auto_merge, allow_merge_commit, default_branch}' ;;
  checks) gh_net pr checks "$1" --repo "$repo" --required ;;
  enable-auto-merge)
    confirm "enable auto-merge for $repo" || die 'Cancelled. No repository setting changed.'
    gh_net repo edit "$repo" --enable-auto-merge ;;
  auto-merge)
    match_pr "$1" "$2"; require_checks "$1"
    printf 'Authorize merge of %s#%s at %s after manual acceptance. GitHub may merge immediately if eligible.\n' "$repo" "$1" "$2" >&2
    confirm "merge PR $1" || die 'Cancelled. No merge authorization sent.'
    match_pr "$1" "$2"; require_checks "$1"
    gh_net pr merge "$1" --repo "$repo" --merge --auto --match-head-commit "$2" ;;
  disable-auto)
    match_pr "$1" ''
    gh_net pr merge "$1" --repo "$repo" --disable-auto ;;
esac

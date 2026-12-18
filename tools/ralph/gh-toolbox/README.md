# Open Backstage Casting GitHub CLI toolbox

A separate, on-demand rootless Podman image for a small set of GitHub commands. It is **not** a Ralph worker or a DahlCode runtime. The launcher requests no repository, home-directory, or container-socket bind mounts. The build does not install packages, download files, push an image, modify `/etc/apt`, or touch either application checkout.

## 1. Build and test offline

Run these commands from the extracted `gh-toolbox` directory. You need Bash, Python 3, and local rootless Podman on Linux amd64 or arm64. Obtain these inputs through your approved software-distribution route:

- `GH_BASE`: an approved clean Linux base with CA certificates and any runtime libraries needed by the binary, already loaded in **your local rootless Podman store**. Use a repository reference pinned as `registry/repository@sha256:…`, not a mutable tag. Do not use the live DahlCode image or any image containing credentials. `podman images --digests` can help you inspect what is already local; a listed digest is not itself approval.
- `GH_ARCHIVE`: the architecture-matched official GitHub CLI Linux `.tar.gz` release file, available from the approved source for [GitHub CLI releases](https://github.com/cli/cli/releases).
- `GH_ARCHIVE_SHA256`: the independently verified SHA-256 for that **archive**, from your trusted release metadata. Do not use a newly computed hash of an untrusted download as proof of origin.

Set the three variables above, then run:

```bash
bash ./gh-box.sh build "$GH_BASE" "$GH_ARCHIVE" "$GH_ARCHIVE_SHA256"
bash ./gh-box.sh version
```

The build validates the archive hash and copies only the expected Linux `gh` binary into a temporary build context. The build and the `gh --version` smoke test use `--network=none` and `--pull=never`. Only after a successful smoke test does the script record the selected immutable image ID at `${XDG_STATE_HOME:-$HOME/.local/state}/open-backstage-gh-toolbox/image-id`. That file holds no credentials. A later successful build updates the selection but does not delete the old image.

## 2. Connect only when needed

For GitHub operations, use the parent launcher’s `--configure` to record the name of an **existing Podman network approved for GitHub access** on this host; `GH_TOOLBOX_NETWORK` is also available as an explicit override. The script will not create one, use host network mode, or inherit proxy environment variables. If your approved route requires a proxy or different trust settings, have the platform owner supply a compatible setup; don't turn off TLS or substitute an unapproved route. A network name is not an egress allowlist.

Set up an approved Podman secret named `open-backstage-gh` (or point `GH_TOOLBOX_SECRET` to a different approved secret **name**, not a token). Use only the authorization needed for the operation. Prefer a read credential for inspection and a separate appropriately authorized credential for writes. Provision using your approved secret-store process. If your process already supplies a protected token file, Podman can create the secret from that file with `podman secret create open-backstage-gh /path/to/approved-token-file`; the standard Podman file driver is not a managed vault. Don't put a token in the build context, script, shell history, repo, or DahlCode container. The launcher presents the secret as `GH_TOKEN` only to the short-lived GitHub helper; do not dump container configuration or environment variables.

Start with a read-only call, after setting the approved network name:

```bash
bash ./gh-box.sh repo
```

## 3. Use GitHub auto-merge without changing Ralph

| Command | Effect |
|---|---|
| `bash ./gh-box.sh repo` | Read the repo's auto-merge setting and whether merge commits are allowed. |
| `bash ./gh-box.sh checks PR_NUMBER` | Show the PR's required status checks. |
| `bash ./gh-box.sh enable-auto-merge` | With confirmation and the proper GitHub permission, enable the repository's ability to opt in to auto-merge. Does not change branch protection or arm any PR. |
| `bash ./gh-box.sh auto-merge PR_NUMBER FULL_REVIEWED_HEAD_SHA` | After manual acceptance, confirm one open same-repo Ralph `review/task-*` PR into `main`. Requires at least one visible required check, all visible required checks passing or pending, and the reviewed head SHA. Uses the merge-commit method. |
| `bash ./gh-box.sh disable-auto PR_NUMBER` | Cancel auto-merge for an eligible open same-repo review PR. |

Replace the uppercase arguments with the actual PR number and its reviewed full head SHA. **No action is needed for PR #51; it already merged.** Use the repo's `main` ruleset or branch protection to require the intended CI checks and reviews before relying on auto-merge. The toolbox preflight is not a replacement for those GitHub rules. The command may merge immediately if all requirements already pass. The SHA check guards the **authorization call**, not all future updates to the PR; if the head subsequently changes, re-review it and disarm auto-merge if needed. The launcher does not use `--admin`, change branch protection, or enable auto-merge for every PR.

## Bundled Ralph integration

`auto-ready` checks the individual GitHub login and repository write access, auto-merge and required
CI configuration without changing it. `ralph-pr` is the host-launcher handoff for
an explicitly accepted branch and SHA. It creates/reuses and requests auto-merge
only for the matching same-repository PR opened by the authenticated user and exact file list. Use the
parent bundle's `ralph-start.sh next` so the reviewed consent and handoff stay
connected. The installed toolbox image and network do not change.

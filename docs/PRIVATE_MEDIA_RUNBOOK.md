# Private Media Delivery & Spaces ACL Rollout Runbook

## Overview

Headshots and audition media (which include media of minors) are stored with `ACL: "private"` in DigitalOcean Spaces and served through [`/api/media/[...key]`](../app/api/media/%5B...key%5D/route.ts):

- **Read-time URL translation (no DB rewrite):** Server-side repositories map stored Spaces URLs (`https://<bucket>.<endpoint>/<key>` and path-style variants) to `/api/media/<encoded-key>` via [`toMediaUrl`](../app/lib/spaces-media.ts). Stored database rows do not need to be mutated.
- **Authorized 302 redirect:** `GET /api/media/[...key]` checks key allowlists and tenant/role/ownership rules, then redirects (`302`) to a short-lived (~5 minute) presigned `GetObjectCommand` URL with `Cache-Control: no-store, private`. Redirecting to a signed S3 URL keeps HTTP `Range` requests working for video seeking.
- **Public Playbill & Lobby TV exception:** Anonymous visitors can load headshots **only** when the headshot belongs to a person in a production whose Digital Playbill (`visibility.showHeadshots`) or enabled FOH Lobby Display exposes headshots for the request's host tenant. Audition videos are **never** exposed anonymously through the playbill/lobby exception.
- **Print Playbill PDF export:** [`fetchRemotePlaybillImage`](../app/lib/print-playbill-pdf.ts) reads Spaces-hosted headshots and posters directly server-side via authenticated S3 `GetObjectCommand` ([`readPrivateSpacesBinary`](../app/lib/spaces-private.ts)) instead of relying on anonymous HTTP fetches.

## Environment Variables

No new environment variables are required. Reuse existing DigitalOcean Spaces configuration:

- `DO_SPACES_BUCKET`
- `DO_SPACES_ENDPOINT` (defaults to `nyc3.digitaloceanspaces.com`)
- `DO_SPACES_REGION` (defaults to `us-east-1`)
- `DO_SPACES_KEY`
- `DO_SPACES_SECRET`

> Also ensure anonymous bucket file listing is disabled in DigitalOcean Spaces (**Bucket Settings -> File Listing -> Restrict File Listing**) per Step 0 of [`scripts/ops/DB_HARDENING_RUNBOOK.md`](../scripts/ops/DB_HARDENING_RUNBOOK.md).

## Ordered Rollout Procedure

Follow this exact sequence so existing UI surfaces experience zero broken images or videos during cutover:

### 1. Deploy Application Code First

Deploy the release containing `/api/media/[...key]`, private presigned uploads, read-time `toMediaUrl()` mapping, and server-side S3 PDF headshot fetching **while legacy objects in Spaces still retain `public-read` ACLs**.

### 2. Verify Live UI & Flows Before Tightening Bucket ACLs

Verify on production (`https://<tenant>.open-backstage.org`):

1. **Authenticated staff / `view_auditions` user:**
   - Audition videos, dance/callback videos, and cast/applicant headshots render via `/api/media/...` (`302` -> signed Spaces GET -> `200`/`206`).
2. **Signed-in household user (non-staff):**
   - Can view their own and their household members' headshots and audition videos via `/api/media/...`.
   - Receiving `404` when requesting another family's `/api/media/...` headshot or audition URL.
3. **Anonymous visitor:**
   - Unauthenticated `GET /api/media/tenants/<tenant>/auditions/...` returns `401`.
   - Public Digital Playbill (`/playbill/...`) and enabled FOH Lobby TV displays render performer headshots when `showHeadshots` is enabled.
4. **Print Playbill PDF export:**
   - Export a playbill PDF (`GET /api/playbill/export?...`) and confirm embedded headshots render cleanly.
5. **New uploads:**
   - Upload a test headshot (Profile / Family Settings / Audition form) and confirm `/api/upload` and `/api/auditions/upload` sign with `private` ACL and persist `/api/media/...`.

### 3. Dry-Run the ACL Migration Script

Run the migration script in default dry-run mode (modifies nothing):

```bash
npm run spaces:make-media-private
```

Optionally inspect a single tenant/prefix first:

```bash
npm run spaces:make-media-private -- --prefix=tenants/cytfred/headshots/
```

Confirm the dry-run summary:
- With `--scope=personal` (Phase 1 rollout before deploying `present-slides`/`uploads`/`gallery` privatization): only `legacy-headshots`, `tenant-headshots`, `tenant-auditions`, and `legacy-root-media` (`<digits>-...` image/video files) appear under `Targeted sensitive`.
- With default `--scope=all` (after deploying the full private-media release): `tenant-present-slides`, `tenant-uploads`, and `tenant-gallery` are also targeted.
- `backups/`, `scripts/`, `tracks/`, `**/mailbox-private/`, `playbills/`, `equipment/`, and intentionally public tenant folders (`posters/`, `blocking-audio/`, `syllabi/`, `playbills/`) are always skipped.

### 4. Apply Private ACLs Incrementally, Then Bucket-Wide

Save stdout to a local log file outside the repository (do **not** commit logs) so you have the exact list of modified keys in case rollback is ever needed.

First apply to a small scope (single tenant folder or `--limit=10`) and spot-check the UI:

```bash
npm run spaces:make-media-private -- --prefix=tenants/cytfred/headshots/ --limit=10 --apply
```

Once verified, apply across all targeted sensitive media keys:

```bash
npm run spaces:make-media-private -- --apply | tee /tmp/make-media-private-applied.log
```

Notice that already-private objects (checked via `GetObjectAclCommand`) are skipped cleanly, making retries idempotent.

### 5. Post-Apply Security Verification

1. Pick a known migrated headshot URL and audition video URL from the log (`https://<bucket>.<endpoint>/<key>`):
   ```bash
   curl -I "https://${DO_SPACES_BUCKET}.${DO_SPACES_ENDPOINT}/<migrated-key>"
   ```
   Confirm direct anonymous access returns HTTP **`403 Forbidden`**.
2. Confirm a known public asset (e.g. `tenants/<tenant>/playbills/...` or `equipment/...`) still works cleanly.
3. Re-verify authorized `/api/media/<key>` redirects (`302`), anonymous audition rejection (`401`), and cross-member rejection (`404`).

## Rollback Procedure

### Scenario A: Object ACLs need to be temporarily restored to `public-read`

Never run a blanket ACL restore across the bucket (that could expose `backups/`, `scripts/`, or `mailbox-private/`). Restore **only** the specific `[applied] privatized (...) <key>` entries recorded in `/tmp/make-media-private-applied.log`:

```bash
grep '^\[applied\] privatized ' /tmp/make-media-private-applied.log \
  | sed -E 's/^\[applied\] privatized \([^)]+\) //' \
  | xargs -I{} aws s3api put-object-acl \
      --bucket "${DO_SPACES_BUCKET}" \
      --key "{}" \
      --acl public-read \
      --endpoint-url "https://${DO_SPACES_ENDPOINT}"
```

### Scenario B: Application deployment needs rollback

- Existing DB rows originally stored as Spaces `https://...` URLs continue working if ACLs are still `public-read`.
- Any rows saved **after** deployment store `/api/media/<key>`, which require the `/api/media/[...key]` route from this release to resolve. Restore ACLs first if rolling back the app version, and inspect/convert any newly created `/api/media/...` rows if rolling back permanently.

## Folder Privacy Matrix & Operational Caveats

- **Privatized folders (signed `ACL: "private"`, served via `/api/media/[...key]`):**
  - `tenants/<tenant>/headshots/*` — staff, `view_auditions`, household owner, or public playbill/lobby exception when enabled.
  - `tenants/<tenant>/auditions/*` — staff, `view_auditions`, or household owner (never exposed anonymously).
  - `tenants/<tenant>/present-slides/*` — tenant staff or `manage_casting` (worship presenter slides/videos).
  - `tenants/<tenant>/gallery/*` — signed-in tenant members, plus anonymous exception only when the image is set as a production's `showImageUrl` cover.
  - `tenants/<tenant>/uploads/*` — tenant staff, `view_cast_list` (global or production team), household owner, or public show cover / playbill headshot exception.
  - Legacy `headshots/*` and legacy single-segment root `<digits>-*` image/video files.
- **Folders intentionally kept `public-read` (non-personal production/program assets):**
  - `posters`, `playbills`, `equipment`, `syllabi`, `blocking-audio` — public show marketing posters, archived playbill scans, stage equipment reference assets, class syllabi, and rehearsal blocking audio tracks.
- **Capacitor / iOS Caveat (`capacitor.config.ts`):**
  - [`capacitor.config.ts`](../capacitor.config.ts) sets `server.url` to `process.env.CAPACITOR_SERVER_URL || "https://open-backstage.org"` with `allowNavigation` covering `open-backstage.org` and `*.open-backstage.org`. Relative `/api/media/...` URLs therefore resolve against the active remote tenant origin. If the mobile wrapper is ever switched to bundled local HTML (`capacitor://localhost`), relative `/api/media/...` paths will need an explicit tenant HTTPS origin prefix.
- **Closed follow-ups:**
  - [`app/api/worship-presenter/slides/upload/route.ts`](../app/api/worship-presenter/slides/upload/route.ts) now signs with `ACL: "private"` and serves via `/api/media/tenants/<tenant>/present-slides/...`.
  - Unreferenced `app/python_scripts/upload_tracks.py` was removed.

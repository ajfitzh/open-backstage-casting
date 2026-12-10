# Postgres Hardening Runbook (`staged-postgres` on the 4 GB droplet `143.198.7.15`)

Status: **plan + tooling only. Nothing in this PR changes the live server, firewall, Postgres
config, DigitalOcean settings or Vercel env vars.** Every step below that does is marked
**[needs OK]**.

## 1. Findings (read-only investigation, 2026-12-09)

| # | Finding | Evidence |
|---|---|---|
| F1 | Postgres 16.16 listens on `0.0.0.0:5432` on the public internet with **`ssl = off`** (server answers an SSLRequest with `N`). Credentials and PII would cross the internet in clear text. | `show ssl` = off; raw SSLRequest reply `N`; `listen_addresses=*`; no `server.crt`/`server.key` in PGDATA |
| F2 | `pg_hba.conf` is the stock image file: the last rule is `host all all all scram-sha-256` (any IP, TLS optional). Password hashing is already `scram-sha-256` (good). | `pg_hba_file_rules` |
| F3 | There is **one** DB role, `openbackstage`, and it is a **superuser** (also CREATEROLE/CREATEDB/REPLICATION). If its password leaks (e.g. Vercel env, logs), the attacker has full server control, including `COPY ... PROGRAM` (code execution inside the container). | `pg_roles` |
| F4 | The password is **not weak or default**: 40 characters, no dictionary words, not the user/db name, 15 distinct characters (looks like a 160-bit random hex string). Brute force over the internet is not realistic. (Value never printed.) | local check of the secret file |
| F5 | The connection string carries **no `sslmode`**, so even after TLS is enabled the app would keep using plain text until the URL/driver changes. Driver: `pg` 8.23.1 `Pool` via `drizzle-orm/node-postgres` (`db/index.ts`), pool max 10 per instance (`POSTGRES_POOL_MAX`), **no pooler**. `max_connections = 100`. | `db/index.ts`, `show max_connections` |
| F6 | **Production on Vercel does not use this database yet.** The Vercel project's `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_URL*`, `PG*` are all Marketplace-integration secrets from the Neon store (`neon-cyan-canvas`, `store_pIWyAsuf5KeGkwuI`, created 2026-12-07, targets production+preview). Hitting `/api/health` on `cytfred.` and `qa.open-backstage.org` produces **zero** new transactions/sessions on the droplet, and the only remote session ever seen on 5432 was our own `psql`. Deleting the Neon store now would take production down. | Vercel project env metadata (values not decrypted); `pg_stat_activity`/`pg_stat_database` sampling |
| F7 | Nothing else in the repo connects to the droplet DB over the network. GitHub Actions use a throw-away `postgres:16-alpine` service container (`playwright.yml`) and the smoke workflow only hits `qa.open-backstage.org` over HTTP. `scripts/run-playwright-shards.ts` refuses non-localhost sources. The backup cron uses `docker exec` (local socket). `deploy.sh` puts `staged-app` on the same Docker network (no public port needed). Port 443 on the droplet currently returns 502 (a reverse proxy with nothing behind it), so no app container is serving. | repo grep; `scripts/ops/*`; probes |
| F8 | Vercel has **no free static egress IP**. Static IPs are a Pro/Enterprise add-on at **$100/month per project** plus Private Data Transfer; Secure Compute is Enterprise. Functions run in `iad1` (AWS us-east-1) with dynamic IPs. So "firewall 5432 to Vercel" is not possible on the current plan without that add-on. | Vercel docs (Networking / Static IPs), response header `x-vercel-id: iad1::` |
| F9 | Spaces bucket `cyt-fredericksburg` (nyc3) has **anonymous file listing enabled**: `GET https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/` returns all 143 object keys. Backups (`backups/postgres/*`) and `scripts/*` are private (403). But **90 root-level objects are public-read** (audition-group videos and headshots from `app/api/auditions/upload`), `tenants/**` playbills and `equipment/**` photos are public by design. The listing hands out the exact URLs of the minors' videos/headshots; without it they are only guessable. No code in the repo relies on anonymous listing (all `ListObjects*` use access keys). | anonymous GET/HEAD; repo grep |
| F10 | The droplet also exposes 22 (SSH), 80, 443 to the world. Whether a DigitalOcean **Cloud Firewall** exists could not be determined from outside (no DO token); ports 2375/3000/6432/8080 are filtered or closed. | TCP probes |

## 2. Who needs to reach 5432

| Client | Needs the public port? | Notes |
|---|---|---|
| Vercel functions (production, after cutover) | **Yes**, from dynamic AWS us-east-1 IPs | Cannot be IP-allowlisted on the current plan (F8) |
| Our box / Grey agents (migrations, seeds, repairs, dumps) | Today yes; after hardening **no** | Use an SSH tunnel to the droplet (`ssh -L 15432:127.0.0.1:5432 root@143.198.7.15`) |
| Droplet services: backup cron, `staged-app`, `deploy.sh` migrations | No (local socket / Docker network) | pg_hba keeps `local trust` and `172.16.0.0/12` |
| GitHub Actions | No | Own service container |
| Teammate tooling | No evidence of any | Ask A whether anyone uses TablePlus/DBeaver/psql against the IP |

## 3. Options compared

| Option | Cost | Closes | Verdict |
|---|---|---|---|
| **A. TLS on in Postgres, private CA with the IP in the cert, `DATABASE_SSL_CA` in the app, `hostssl`-only rules** | $0, no downtime | Eavesdropping, MITM (full cert + IP verification), plain-text logins | **Do first** |
| **B. Least-privilege runtime role `ob_app` + superuser blocked from the internet** | $0, no downtime | Credential leak = full server takeover (F3) | **Do with A** |
| C. DO Cloud Firewall allowlisting Vercel | $0 but **not feasible** (dynamic IPs); allowlisting all AWS us-east-1 ranges is fragile and still lets any AWS customer in | n/a | Reject for 5432. **Do** use a Cloud Firewall to restrict **SSH (22)** to A's IP |
| D. Vercel Static IPs + DO Cloud Firewall allowlist of 2 IPs | $100/mo/project + transfer | Removes public exposure of 5432 almost entirely | Best-in-class but not "cheapest"; revisit if budget allows |
| E. Pooler (PgBouncer/pgcat) on the droplet | $0 | Connection exhaustion, not exposure. Adds a second public port and TLS config; transaction pooling needs care with Drizzle prepared statements | Not needed now. Instead set `POSTGRES_POOL_MAX=5` and watch `numbackends` |
| F. WebSocket/HTTP DB proxy behind 443 (`@neondatabase/serverless` is already a dependency) so 5432 can bind to localhost | $0 + code change | Public 5432 | Larger change; consider later |
| G. Rotate/strengthen password | $0 | Nothing needed now (F4); rotate once when switching to `ob_app` | Included in B |
| H. Spaces: turn off anonymous listing | $0 | F9 enumeration | **Do now, independent of everything else** |

**Recommended order:** H -> (read-only checks) -> A -> B -> cutover Vercel to the droplet -> tighten pg_hba -> SSH firewall -> backups PR. Reason: A and B are invisible to current traffic (nobody uses the droplet over the network yet, F6), so they carry no risk; tightening `pg_hba` comes **after** the app is on `ob_app` over TLS.

## 4. Steps

Legend: **[A-dash]** = A at a dashboard; **[droplet]** = a shell on the droplet (DO web *Console* works, no SSH key needed; or A adds a public key for Grey); **[Grey]** = Grey from the box with `psql`/Vercel API once A says go.

### Step 0 - Turn off anonymous bucket listing (H) [A-dash] - 1 minute, zero downtime
1. DigitalOcean -> **Spaces Object Storage** -> bucket `cyt-fredericksburg` -> **Settings** tab.
2. **File Listing** -> **Edit** -> choose **Restrict File Listing** -> **Save**.
   (If a bucket policy / bucket ACL set through the S3 API overrides this, set bucket ACL to `private` with the Spaces key: `aws s3api put-bucket-acl --bucket cyt-fredericksburg --acl private --endpoint-url https://nyc3.digitaloceanspaces.com`.)
3. Verify [Grey]: `curl -s https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/ | head -c 300` returns `AccessDenied` (today: XML listing); a known public file (e.g. a `tenants/cytfred/playbills/*.jpg`) still returns HTTP 200.
4. Rollback: same screen -> **Enable File Listing**.
5. Impact: none for the app (listing only uses access keys). Per-object ACLs are untouched, so existing media URLs keep working.
6. Follow-up (later PR): store audition videos/headshots as `private` and serve via presigned URLs.

### Step 1 - Read-only confirmations [A-dash] - 5 minutes
- Vercel -> project `open-backstage-casting` -> Settings -> Environment Variables: confirm `DATABASE_URL` is shown as managed by **Neon** (F6).
- DigitalOcean -> Networking -> **Firewalls**: is any firewall attached to the droplet? What does it allow on 22/5432? (Report back; do not change.)
- DigitalOcean -> Droplet -> **Backups** tab: enabled? (Weekly image, about +20% of the droplet price.)
- Does anyone on the team connect to the DB IP with a desktop client?

### Step 2 - Generate certificates (A) [droplet] - zero downtime
Generating on the droplet means the server key never crosses the network.
```bash
cd /root/open-backstage-casting && git pull          # after this PR is merged (or copy scripts/ops/pg-tls/)
./scripts/ops/pg-tls/generate-certs.sh --out /root/pg-tls --ip 143.198.7.15
# Copy ca.key into a password manager, then keep /root/pg-tls/ca.key mode 600 (or delete it; it is only needed to re-issue the server cert).
cat /root/pg-tls/ca.crt        # PUBLIC. Paste this to Grey / into Vercel as DATABASE_SSL_CA later.
```
Server cert validity is 825 days: **put a calendar reminder 60 days before expiry** (`openssl x509 -in /root/pg-tls/server.crt -noout -enddate`). Renewal = re-run generate-certs with the same CA key (or a new one, which needs a new `DATABASE_SSL_CA`).

### Step 3 - Enable TLS in Postgres (A) [droplet, needs OK] - 0 downtime, no restart
```bash
./scripts/ops/pg-tls/enable-postgres-tls.sh --cert-dir /root/pg-tls --dry-run
./scripts/ops/pg-tls/enable-postgres-tls.sh --cert-dir /root/pg-tls
```
- What changes: two files in PGDATA, `ALTER SYSTEM SET ssl='on'` (in `postgresql.auto.conf`), `pg_reload_conf()`. A bad certificate makes the reload fail while Postgres **keeps serving** with `ssl` unchanged. Existing connections are not touched. Clients that do not ask for TLS still work at this point.
- Rollback: `./scripts/ops/pg-tls/enable-postgres-tls.sh --rollback` (`ALTER SYSTEM RESET ssl` + reload).
- Verify [Grey, from the box; needs `ca.crt` saved locally]:
  ```bash
  python3 - <<'PY'   # SSLRequest must now answer 'S' (was 'N')
  import socket,struct;s=socket.create_connection(("143.198.7.15",5432),timeout=6)
  s.sendall(struct.pack("!II",8,80877103));print(s.recv(1))
  PY
  openssl s_client -starttls postgres -connect 143.198.7.15:5432 -CAfile ca.crt -verify_ip 143.198.7.15 -verify_return_error </dev/null 2>&1 | grep -E "Verification|Protocol|Cipher"
  PGSSLMODE=verify-full PGSSLROOTCERT=./ca.crt psql "host=143.198.7.15 dbname=openbackstage user=openbackstage" -c "select ssl, version from pg_stat_ssl where pid=pg_backend_pid()"   # password from PGPASSWORD env
  ```
  Expected: `Verification: OK`, `TLSv1.3`, `ssl = t`.
- Also check: `sslmode=verify-full` with the **wrong** CA fails (proves verification is real).

### Step 4 - Add the least-privilege role (B) [Grey with OK, or droplet] - 0 downtime
```bash
APP_PW="$(openssl rand -hex 24)"      # save in a password manager immediately; never echo it
docker exec -i -u postgres staged-postgres psql -X -U openbackstage -d openbackstage \
  -v ON_ERROR_STOP=1 -v app_password="$APP_PW" < scripts/ops/pg-tls/create-app-role.sql
```
Rehearse first on a scratch copy (same pattern as the cytfred migration rehearsal):
```bash
docker exec -u postgres staged-postgres createdb -U openbackstage -T openbackstage ob_rehearse   # needs no other sessions on the template
# run create-app-role.sql with -d ob_rehearse (it uses current_database(), so no edits), then
# point a local `next start` (DATABASE_URL=ob_app@.../ob_rehearse, DATABASE_SSL_CA=...) at it and click through login, casting, check-in, blocking board.
docker exec -u postgres staged-postgres dropdb -U openbackstage ob_rehearse
```
Verify: `select rolsuper from pg_roles where rolname='ob_app'` is `f`; as `ob_app`: `select count(*) from people` works; `create table x(i int)` fails; `select * from drizzle.__drizzle_migrations` fails.
Rollback: `DROP OWNED BY ob_app; DROP ROLE ob_app;`.
Risk: if some code path needs DDL/ownership at runtime it will fail with `permission denied`; a grep found none. Keep the rehearsal.

### Step 5 - Cutover Vercel from Neon to the droplet [A-dash + Grey, needs OK] - ~2-3 min of errors unless sequenced
Pre-flight [Grey]: re-compare row counts Neon vs droplet (they matched exactly when checked at ~10:45 PM ET on Dec 9); if anything changed, repeat the export->load from `/workspace/cytfred-migration/`.
1. [A-dash] Vercel -> project -> Settings -> Environment Variables. Integration-managed `DATABASE_URL` is read-only, so the Neon store must be **disconnected from this project** (Storage -> `neon-cyan-canvas` -> Projects -> disconnect `open-backstage-casting`). This removes all the Neon-managed vars from the project; the Neon database itself is untouched.
2. [A-dash] Immediately add (Production **and** Preview if previews should use it):
   - `DATABASE_URL` = `postgresql://ob_app:<APP_PW>@143.198.7.15:5432/openbackstage` (Sensitive)
   - `DATABASE_SSL_CA` = contents of `ca.crt`
   - `POSTGRES_POOL_MAX` = `5`
3. [A-dash] Deployments -> latest production -> **Redeploy** (env changes only apply to new deployments). This PR must be merged first (it adds `DATABASE_SSL_CA` support; without it the driver would fall back to plain text).
4. Verify [Grey]: `/api/health` -> `db:"up"`; on the droplet `select client_addr, usename, ssl from pg_stat_activity a join pg_stat_ssl s using (pid) where datname='openbackstage'` shows `ob_app` with `ssl=t` from AWS addresses; sign in on `cytfred.open-backstage.org`.
5. Rollback: re-connect the Neon store to the project (restores the managed vars), redeploy. Neon must stay available (do **not** delete it) until Step 7.
Downtime note: between disconnect and redeploy finishing the live site returns DB errors (~2-3 min). Do it in a quiet hour.

### Step 6 - Tighten pg_hba (only after Step 5 works) [droplet, needs OK] - 0 downtime
```bash
./scripts/ops/pg-tls/apply-pg-hba.sh --file scripts/ops/pg-tls/pg_hba.hardened.conf --dry-run
./scripts/ops/pg-tls/apply-pg-hba.sh --file scripts/ops/pg-tls/pg_hba.hardened.conf
```
Result: from the internet only `ob_app` over TLS with a SCRAM password; plain-text and the superuser are refused; `local`, loopback and Docker-network paths (backup cron, tunnels) unchanged. The script backs up the old file, validates via `pg_hba_file_rules` (restores automatically on errors), reloads without dropping sessions.
Rollback: `./scripts/ops/pg-tls/apply-pg-hba.sh --rollback`.
Verify [Grey]: (a) `psql "sslmode=disable ... user=ob_app"` -> `no pg_hba.conf entry ... no encryption`; (b) `psql "sslmode=verify-full ... user=openbackstage"` from the box -> rejected; (c) app still healthy; (d) admin work now goes through `ssh -L 15432:127.0.0.1:5432 root@143.198.7.15` and connects as `openbackstage` to `127.0.0.1:15432` (arrives from the Docker bridge, allowed).
Caveat: the `172.16.0.0/12` rule also admits the superuser to anything on the droplet's Docker bridges. That is intended (same trust boundary as root on the droplet).

### Step 7 - Housekeeping [A-dash / droplet]
- DO Cloud Firewall on the droplet: inbound **22 only from A's IP/VPN** (or use Tailscale and close 22), 80/443 from anywhere, 5432 from anywhere (cannot be narrowed, see C). Applying a firewall does not kill existing connections; test SSH from a second terminal before closing the first. Rollback: detach the firewall in the DO dashboard.
- Once the backup-encryption change is merged/applied and a nightly backup containing cytfred has been verified (restore test), Neon can be deleted (Neon is currently the only other copy and **production's database**).
- Calendar: cert renewal reminder (Step 2); quarterly restore test.

## 5. Risks
- **Neon is still production.** Do not delete or downgrade-then-delete it before Step 5 and one verified nightly backup (F6).
- Cutover window of ~2-3 min of DB errors; mitigated by doing it in a quiet hour and having the rollback ready.
- `DATABASE_SSL_CA` must be present before the URL changes to the droplet; otherwise the pool silently stays in plain text (nothing fails). Verify with `pg_stat_ssl` (Step 5.4).
- A mistyped `pg_hba.conf` could lock out remote clients; the script validates and auto-restores, and `local trust` keeps the Docker/`docker exec` path alive, so recovery is always possible from the droplet.
- The superuser password is still in `/cursor/...` files on Grey's box and in prior shell history of whoever ran the migration; rotate it after Step 6 (`ALTER ROLE openbackstage PASSWORD ...` via the tunnel) and update any local tooling.
- 100 `max_connections` vs up to N Vercel instances x pool size. With `POSTGRES_POOL_MAX=5` and `CONNECTION LIMIT 80` on `ob_app`, a traffic spike gives clean "too many connections" errors instead of starving admin access (20 slots stay free for admin/backup). Consider `attachDatabasePool` from `@vercel/functions` later.
- Certificate expiry (825 days) will break the app abruptly if forgotten.
- Self-managed Postgres still has no PITR/replica (see backup proposal); hardening does not change that.

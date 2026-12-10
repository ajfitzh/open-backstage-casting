# Staged PostgreSQL Backup & Restore Runbook

Automated daily backups of the Dockerized PostgreSQL database (`staged-postgres`) on DigitalOcean Droplet `143.198.7.15` to DigitalOcean Spaces (`cyt-fredericksburg`, prefix `backups/postgres/`), with **AES256 GPG encryption** and tiered retention of **7 daily + 4 weekly** copies (plus a 3-backup safety floor). Passing `--retention-days N` restores the legacy flat N-day window.

---

## 1. One-Time Setup on Droplet (`143.198.7.15`)

1. **Clone or pull the repo** on the droplet (e.g. `/root/open-backstage-casting`) and install dependencies:
   ```bash
   cd /root/open-backstage-casting
   git pull origin main
   npm ci --omit=optional
   ```

2. **Create `/root/open-backstage-casting/.env.backup`** (never commit this file) with your DigitalOcean Spaces credentials and Postgres user/db:
   ```bash
   cat > /root/open-backstage-casting/.env.backup <<'EOF'
   PGUSER=openbackstage
   PGDATABASE=openbackstage
   DO_SPACES_ENDPOINT=https://nyc3.digitaloceanspaces.com
   DO_SPACES_REGION=us-east-1
   DO_SPACES_BUCKET=cyt-fredericksburg
   DO_SPACES_KEY=<YOUR_SPACES_ACCESS_KEY>
   DO_SPACES_SECRET=<YOUR_SPACES_SECRET_KEY>
   EOF
   chmod 600 /root/open-backstage-casting/.env.backup
   ```

3. **Create the encryption passphrase file** (required — the script refuses to upload an unencrypted dump):
   ```bash
   command -v gpg >/dev/null || apt-get install -y gnupg
   umask 077
   openssl rand -base64 48 > /root/.backup-gpg-passphrase
   chmod 600 /root/.backup-gpg-passphrase
   ```
   Then **save a copy of the passphrase in a password manager**. Without it every encrypted backup is unreadable, and a copy that lives only on the droplet is lost if the droplet is.
   Override the path with `BACKUP_GPG_PASSPHRASE_FILE=/path` if needed.

4. **Verify the backup script in dry-run mode** (dumps locally, tests Spaces listing & retention plan without uploading or deleting):
   ```bash
   /root/open-backstage-casting/scripts/ops/backup-postgres.sh --dry-run
   ```

---

## 2. Daily Cron Schedule (3:00 AM EST / 08:00 UTC)

Open root's crontab on `143.198.7.15`:

```bash
crontab -e
```

Add the following entry (runs daily at `08:00 UTC`, logging stdout/stderr to `/var/log/staged-pg-backup.log`):

```cron
0 8 * * * /root/open-backstage-casting/scripts/ops/backup-postgres.sh >> /var/log/staged-pg-backup.log 2>&1
```

Inspect recent backup logs at any time:

```bash
tail -n 50 /var/log/staged-pg-backup.log
```

---

## 3. Running a Manual Backup

```bash
/root/open-backstage-casting/scripts/ops/backup-postgres.sh
```

Custom retention window (e.g., 45 days):

```bash
/root/open-backstage-casting/scripts/ops/backup-postgres.sh --retention-days 45
```

---

## 4. Single-Command Restore Procedure

1. Download the desired backup from DigitalOcean Spaces (`cyt-fredericksburg/backups/postgres/staged-pg-YYYY-MM-DD-HHMM.sql.gz.gpg`; older pre-encryption files end in `.sql.gz`) onto the droplet.
2. **Decrypt encrypted backups first** (skip for legacy plain `.sql.gz` files):
   ```bash
   gpg --batch --passphrase-file /root/.backup-gpg-passphrase \
     -o staged-pg-<YYYY-MM-DD-HHMM>.sql.gz \
     -d staged-pg-<YYYY-MM-DD-HHMM>.sql.gz.gpg
   gzip -t staged-pg-<YYYY-MM-DD-HHMM>.sql.gz   # sanity check
   ```
3. Restore directly into `staged-postgres`:

```bash
gunzip -c <file>.sql.gz | docker exec -i staged-postgres psql -U openbackstage -d openbackstage
```

> **Tip (Clean Disaster Recovery):** If restoring into a fresh database container or replacing corrupted data, recreate the database first:
> ```bash
> docker exec staged-postgres psql -U openbackstage -d postgres -c "DROP DATABASE IF EXISTS openbackstage; CREATE DATABASE openbackstage OWNER openbackstage;"
> gunzip -c <file>.sql.gz | docker exec -i staged-postgres psql -U openbackstage -d openbackstage
> ```

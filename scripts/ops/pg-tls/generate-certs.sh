#!/usr/bin/env bash
# scripts/ops/pg-tls/generate-certs.sh
# Creates a private CA and a Postgres server certificate for the droplet.
# Runs ENTIRELY LOCALLY (needs only openssl). It never touches the server.
#
#   ./scripts/ops/pg-tls/generate-certs.sh --out ./pg-tls-out \
#       --ip 143.198.7.15 [--dns db.example.org] [--server-days 825] [--ca-days 3650]
#
# Outputs (all chmod 600 except the public certs):
#   ca.crt      PUBLIC. Goes into the Vercel env var DATABASE_SSL_CA and to clients
#               (NODE_EXTRA_CA_CERTS / psql sslrootcert). Safe to share.
#   ca.key      SECRET. Keep offline in a password manager. Needed only to re-issue
#               the server cert. Never copy it to the droplet.
#   server.crt  PUBLIC. Copied to the droplet's PGDATA.
#   server.key  SECRET. Copied to the droplet's PGDATA (0600, owner postgres).
set -euo pipefail

OUT=""
IP=""
DNS=""
SERVER_DAYS=825
CA_DAYS=3650

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out) OUT="$2"; shift 2 ;;
    --ip) IP="$2"; shift 2 ;;
    --dns) DNS="$2"; shift 2 ;;
    --server-days) SERVER_DAYS="$2"; shift 2 ;;
    --ca-days) CA_DAYS="$2"; shift 2 ;;
    -h|--help) sed -n 2,20p "$0"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

[[ -n "$OUT" && -n "$IP" ]] || { echo "Usage: $0 --out DIR --ip DROPLET_IP [--dns NAME]" >&2; exit 2; }
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }
[[ ! -e "$OUT/ca.key" ]] || { echo "Refusing to overwrite existing $OUT/ca.key" >&2; exit 1; }

umask 077
mkdir -p "$OUT"

SAN="IP:${IP}"
[[ -n "$DNS" ]] && SAN="${SAN},DNS:${DNS}"

# 1. CA (ECDSA P-256)
openssl ecparam -name prime256v1 -genkey -noout -out "$OUT/ca.key"
openssl req -x509 -new -key "$OUT/ca.key" -sha256 -days "$CA_DAYS" \
  -subj "/O=Open Backstage/CN=Open Backstage Postgres CA" \
  -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out "$OUT/ca.crt"

# 2. Server key + CSR + cert signed by the CA, with the IP (and optional DNS name) as SAN
openssl ecparam -name prime256v1 -genkey -noout -out "$OUT/server.key"
openssl req -new -key "$OUT/server.key" -subj "/O=Open Backstage/CN=${DNS:-$IP}" -out "$OUT/server.csr"
cat > "$OUT/server.ext" <<EXT
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
subjectAltName=${SAN}
EXT
openssl x509 -req -in "$OUT/server.csr" -CA "$OUT/ca.crt" -CAkey "$OUT/ca.key" -CAcreateserial \
  -sha256 -days "$SERVER_DAYS" -extfile "$OUT/server.ext" -out "$OUT/server.crt" 2>/dev/null
rm -f "$OUT/server.csr" "$OUT/server.ext" "$OUT/ca.srl"

chmod 600 "$OUT/ca.key" "$OUT/server.key"
chmod 644 "$OUT/ca.crt" "$OUT/server.crt"

# 3. Self-check
openssl verify -CAfile "$OUT/ca.crt" -verify_ip "$IP" "$OUT/server.crt" >/dev/null
echo "OK: server cert verifies against the CA for IP ${IP}"
openssl x509 -in "$OUT/server.crt" -noout -subject -enddate -ext subjectAltName
echo
echo "Next: base64 -w0 $OUT/ca.crt   # (optional) one-line form for DATABASE_SSL_CA"
echo "Store $OUT/ca.key offline. Do not commit anything in $OUT (*.pem is ignored; .key/.crt are not!)."

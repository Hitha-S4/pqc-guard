#!/usr/bin/env bash
# Probe TLS endpoints and write a CSV that PQC-Guard can import.
#
#   ./scripts/pqc-scan.sh hosts.txt > scan.csv
#
# hosts.txt: one "host" or "host:port" per line (# comments allowed).
# Needs OpenSSL 3.5+ (ML-KEM support). The client offers the hybrid group
# first, so the negotiated group shows what the SERVER is capable of.
set -euo pipefail

OPENSSL="${OPENSSL:-openssl}"
GROUPS_OFFERED="${GROUPS_OFFERED:-X25519MLKEM768:SecP256r1MLKEM768:x25519:secp256r1:secp384r1}"

if ! "$OPENSSL" list -kem-algorithms 2>/dev/null | grep -qi mlkem; then
  echo "error: $("$OPENSSL" version) has no ML-KEM; install OpenSSL 3.5+ or set OPENSSL=/path/to/openssl" >&2
  exit 1
fi

echo "host,port,tls_version,group,cipher,sig_alg,timestamp"
grep -v '^\s*#' "${1:-/dev/stdin}" | while read -r target; do
  [ -z "$target" ] && continue
  host="${target%%:*}"
  port="${target##*:}"; [ "$port" = "$target" ] && port=443
  out="$(timeout 10 "$OPENSSL" s_client -connect "$host:$port" -servername "$host" \
          -groups "$GROUPS_OFFERED" -brief </dev/null 2>&1 || true)"
  version="$(sed -n 's/^Protocol version: *//p' <<<"$out" | head -1)"
  cipher="$(sed -n 's/^Ciphersuite: *//p' <<<"$out" | head -1)"
  group="$(sed -n -E 's/^(Negotiated TLS1.3 group|Server Temp Key|Negotiated group): *([^, ]+).*/\2/p' <<<"$out" | head -1)"
  sig="$(sed -n -E 's/^(Peer signature type|Signature type): *//p' <<<"$out" | head -1)"
  [ -z "$version" ] && { echo "warn: no handshake with $host:$port" >&2; continue; }
  echo "$host,$port,$version,$group,$cipher,$sig,$(date -u +%Y-%m-%dT%H:%M:%SZ)"
done

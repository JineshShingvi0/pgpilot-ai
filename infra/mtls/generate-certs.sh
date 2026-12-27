#!/usr/bin/env bash
set -euo pipefail

# Generate internal Root CA and mTLS certificates for PGPilot AI services.
OUT_DIR="$(cd "$(dirname "$0")" && pwd)/certs"
mkdir -p "$OUT_DIR"

openssl genrsa -out "$OUT_DIR/ca.key" 4096
openssl req -x509 -new -nodes -key "$OUT_DIR/ca.key" -sha256 -days 825 \
  -subj "/CN=PGPilot-Internal-Root-CA/O=PGPilot-AI" \
  -out "$OUT_DIR/ca.crt"

issue_cert() {
  local name="$1"
  local cn="$2"
  openssl genrsa -out "$OUT_DIR/${name}.key" 2048
  openssl req -new -key "$OUT_DIR/${name}.key" \
    -subj "/CN=${cn}/O=PGPilot-AI" \
    -out "$OUT_DIR/${name}.csr"
  cat > "$OUT_DIR/${name}.ext" <<EOF
basicConstraints=CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth, clientAuth
subjectAltName = DNS:${cn},DNS:localhost,IP:127.0.0.1
EOF
  openssl x509 -req -in "$OUT_DIR/${name}.csr" -CA "$OUT_DIR/ca.crt" \
    -CAkey "$OUT_DIR/ca.key" -CAcreateserial -out "$OUT_DIR/${name}.crt" \
    -days 365 -sha256 -extfile "$OUT_DIR/${name}.ext"
  cat "$OUT_DIR/${name}.crt" "$OUT_DIR/${name}.key" > "$OUT_DIR/${name}.pem"
  rm -f "$OUT_DIR/${name}.csr" "$OUT_DIR/${name}.ext"
  chmod 600 "$OUT_DIR/${name}.key" "$OUT_DIR/${name}.pem"
}

issue_cert "backend-client" "pgpilot-backend"
issue_cert "admin-gateway-client" "pgpilot-admin-gateway"
issue_cert "postgres-server" "postgres"
issue_cert "redis-server" "redis"
issue_cert "mongo-server" "mongodb"
issue_cert "elastic-server" "elasticsearch"

echo "mTLS CA and service certificates generated under: $OUT_DIR"

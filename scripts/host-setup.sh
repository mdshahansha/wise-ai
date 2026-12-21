#!/usr/bin/env bash
# Sets up this computer as the FlatMate host on your Tailscale network.
# - Finds this machine's Tailscale IP and MagicDNS name
# - Gets an HTTPS certificate with `tailscale cert` (needs MagicDNS + HTTPS enabled in the Tailscale admin console)
# - Writes apps/server/.env (the old one is kept as .env.bak)
# - Builds the web app so the host serves it
# Run from the repository root: bash scripts/host-setup.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA_DIR="$ROOT/data"
CERT_DIR="$DATA_DIR/certs"
ENV_FILE="$ROOT/apps/server/.env"
PORT="${FLATMATE_PORT:-8443}"

if ! command -v tailscale >/dev/null 2>&1; then
  if [ -x "/Applications/Tailscale.app/Contents/MacOS/Tailscale" ]; then
    tailscale() { "/Applications/Tailscale.app/Contents/MacOS/Tailscale" "$@"; }
  else
    echo "Tailscale is not installed. Install it from https://tailscale.com/download and sign in, then run this again." >&2
    exit 1
  fi
fi

TS_IP="$(tailscale ip -4 | head -n1)"
if [ -z "$TS_IP" ]; then
  echo "Tailscale is not connected. Open Tailscale and sign in, then run this again." >&2
  exit 1
fi

TS_NAME="$(tailscale status --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const n=JSON.parse(s).Self.DNSName||"";process.stdout.write(n.replace(/\.$/,""))})')"
if [ -z "$TS_NAME" ]; then
  echo "MagicDNS name not found. Turn on MagicDNS in the Tailscale admin console (DNS page), then run this again." >&2
  exit 1
fi

echo "Tailscale IP:   $TS_IP"
echo "MagicDNS name:  $TS_NAME"

mkdir -p "$CERT_DIR"
chmod 700 "$CERT_DIR"
echo "Requesting HTTPS certificate for $TS_NAME ..."
if ! tailscale cert --cert-file "$CERT_DIR/host.crt" --key-file "$CERT_DIR/host.key" "$TS_NAME"; then
  echo "Certificate request failed. Turn on HTTPS Certificates in the Tailscale admin console (DNS page), then run this again." >&2
  exit 1
fi
chmod 600 "$CERT_DIR/host.key"

if [ -f "$ENV_FILE" ]; then cp "$ENV_FILE" "$ENV_FILE.bak"; fi
cat > "$ENV_FILE" <<ENV
# Written by scripts/host-setup.sh. Previous file: .env.bak
FLATMATE_HOST=$TS_IP
FLATMATE_PORT=$PORT
FLATMATE_DATA_DIR=$DATA_DIR
FLATMATE_TLS_CERT=$CERT_DIR/host.crt
FLATMATE_TLS_KEY=$CERT_DIR/host.key
FLATMATE_PUSH_SUBJECT=https://$TS_NAME:$PORT
ENV

echo "Building the web app ..."
(cd "$ROOT" && pnpm --filter @flatmate/web build >/dev/null)

echo
echo "Done. Start the host with:  pnpm host"
echo "Flatmates open:             https://$TS_NAME:$PORT"
echo "Certificates last 90 days. Run this script again to renew."

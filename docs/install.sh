#!/bin/sh
# Installs orca-connect to ~/.orca-connect (no root, no global npm). Safe to run again.
# Usage: curl -fsSL https://raw.githubusercontent.com/Rajeev-SG/orca-connect/main/install.sh | sh
# Testing from a local checkout: ORCA_CONNECT_SRC=/path/to/orca-connect sh install.sh
set -eu

REPO="${ORCA_CONNECT_REPO:-Rajeev-SG/orca-connect}"
REF="${ORCA_CONNECT_REF:-main}"
DEST="${ORCA_CONNECT_HOME:-$HOME/.orca-connect}"

die() { printf 'orca-connect install: %s\n' "$*" >&2; exit 1; }

command -v node >/dev/null 2>&1 || die "Node.js is not installed. Install Node 18 or newer from https://nodejs.org (macOS: brew install node), then run this again."
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || die "Node.js $(node -v) is too old. Install Node 18 or newer, then run this again."

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT INT TERM

if [ -n "${ORCA_CONNECT_SRC:-}" ]; then
  [ -f "$ORCA_CONNECT_SRC/bin/orca-connect.js" ] || die "ORCA_CONNECT_SRC does not look like an orca-connect checkout."
  src="$ORCA_CONNECT_SRC"
else
  command -v curl >/dev/null 2>&1 || die "curl is required."
  command -v tar >/dev/null 2>&1 || die "tar is required."
  curl -fsSL "${ORCA_CONNECT_TARBALL_URL:-https://github.com/$REPO/archive/refs/heads/$REF.tar.gz}" | tar -xz -C "$tmp" || die "Could not download $REPO ($REF). Check your internet connection."
  src="$(find "$tmp" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
fi

ORCA_CONNECT_HOME="$DEST" node "$src/bin/orca-connect.js" install

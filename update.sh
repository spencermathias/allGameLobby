#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

git -C "$ROOT" pull --ff-only
npm --prefix "$ROOT" install --package-lock-only --save-exact allgameplugin@latest
npm --prefix "$ROOT" ci

npm --prefix "$ROOT" start
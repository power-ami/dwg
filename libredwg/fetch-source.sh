#!/usr/bin/env bash
# Gets the exact LibreDWG source into the folder given. Git checks the contents against the commit IDs.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
source "$here/versions.env"
dir=${1:?usage: fetch-source.sh <folder>}

fetch() { # repo, commit, folder
  if [ "$(git -C "$3" rev-parse HEAD 2>/dev/null || true)" != "$2" ] || [ ! -e "$3/.git" ]; then
    rm -rf "$3"
    git init -q "$3"
    git -C "$3" fetch -q --depth 1 "$1" "$2"
    git -C "$3" -c advice.detachedHead=false checkout -q FETCH_HEAD
  fi
  test "$(git -C "$3" rev-parse HEAD)" = "$2"
}

fetch "$LIBREDWG_REPO" "$LIBREDWG_COMMIT" "$dir"
# LibreDWG pins jsmn itself. Ours must be the same one.
test "$(git -C "$dir" rev-parse HEAD:jsmn)" = "$JSMN_COMMIT"
fetch "$JSMN_REPO" "$JSMN_COMMIT" "$dir/jsmn"

#!/usr/bin/env bash
# Packs everything the browser build is made from: the exact LibreDWG source with jsmn, the exact
# zlib source, our wrapper, the build scripts and the versions. Each release attaches the result.
#   libredwg/source-archive.sh <output file.tar.gz>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
source "$here/versions.env"
out=$(realpath "${1:?usage: source-archive.sh <output file.tar.gz>}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
name=powerami-dwg-libredwg-${LIBREDWG_COMMIT:0:12}
top=$work/$name

"$here/fetch-source.sh" "$top/libredwg"
git -C "$top/libredwg" clean -fdxq -e jsmn
rm -rf "$top/libredwg/.git" "$top/libredwg/jsmn/.git"
mkdir -p "$top/build" "$top/zlib"
cp "$here"/{build.sh,fetch-source.sh,source-archive.sh,wrapper.c,versions.env,README.md} "$top/build/"
curl -fsSL "$ZLIB_URL" -o "$top/zlib/zlib.tar.gz"
echo "$ZLIB_SHA512  $top/zlib/zlib.tar.gz" | sha512sum --check --quiet
cp "$here/../LICENSE" "$top/"
tar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -C "$work" -c "$name" | gzip -9n > "$out"
ls -l "$out"

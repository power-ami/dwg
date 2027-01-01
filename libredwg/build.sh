#!/usr/bin/env bash
# Builds LibreDWG for the browser from its pinned source:
#   libredwg/build.sh [output folder]     (default: libredwg/dist)
# Needs git, autoconf, automake, libtool, perl, and the Emscripten version in versions.env.
# LibreDWG's own code is not changed.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
source "$here/versions.env"
out=${1:-$here/dist}
mkdir -p "$out"
out=$(cd "$out" && pwd)
work=${LIBREDWG_BUILD_DIR:-$here/build}
src=$work/libredwg

found=$(emcc --version | sed -n '1s/.* \([0-9][0-9.]*\) (.*/\1/p')
if [ "$found" != "$EMSCRIPTEN_VERSION" ]; then
  echo "This build needs Emscripten $EMSCRIPTEN_VERSION. Found: ${found:-none}." >&2
  exit 1
fi

"$here/fetch-source.sh" "$src"
cd "$src"
git clean -fdxq -e jsmn
git checkout -q -- .
# LibreDWG's autogen.sh works the version out from git tags, which change. Fix it instead.
echo "$LIBREDWG_VERSION" | tee .version > .tarball-version

# No paths from this machine in the result, so the same source gives the same file anywhere.
flags="-O2 -DNDEBUG -w -sUSE_ZLIB=1 -ffile-prefix-map=$work=."
export LC_ALL=C TZ=UTC SOURCE_DATE_EPOCH=0
autoreconf -f --install --symlink -I m4
emconfigure ./configure CC=emcc CFLAGS="$flags" \
  --disable-shared --disable-bindings --disable-python --disable-docs --disable-dependency-tracking
emmake make -j"$(nproc)" -C src libredwg.la

# 8 MB stack: LibreDWG's DWG writer crashes with Emscripten's default of 64 KB.
emcc $flags "$here/wrapper.c" -Iinclude -Isrc src/.libs/libredwg.a -o "$work/libredwg.mjs" \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node \
  -sSTACK_SIZE=8MB -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=4GB \
  -sEXPORTED_RUNTIME_METHODS=ccall,FS -sDYNAMIC_EXECUTION=0

cp "$work/libredwg.mjs" "$out/libredwg.mjs"
# Cloudflare Pages allows 25 MiB per file, so only the compressed copy is kept. -n leaves out the time.
gzip -9nc "$work/libredwg.wasm" > "$out/libredwg.wasm.gz"
(cd "$out" && sha256sum libredwg.mjs libredwg.wasm.gz > SHA256SUMS && cat SHA256SUMS && ls -l)

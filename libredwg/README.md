# LibreDWG for the browser

[LibreDWG](https://github.com/LibreDWG/libredwg) reads and writes DWG files. The published browser
packages leave out its DWG writer, so this folder builds it with the writer on. LibreDWG's own code
is not changed.

| File | What it is |
| --- | --- |
| `versions.env` | The exact LibreDWG, jsmn, zlib and Emscripten versions |
| `wrapper.c` | The two functions the page can call: `read_dwg` (DWG to LibreDWG's JSON) and `write_dwg` (DXF to R2000 DWG) |
| `build.sh` | The whole build |
| `source-archive.sh` | Packs the exact source, for each release |
| `dist/` | The result. The page uses these files |

The commit is newer than LibreDWG 0.15, because 0.15 loses the "does not print" setting on layers.

## Building

Install git, autoconf, automake, libtool, perl and the Emscripten version in `versions.env`, then run:

```sh
libredwg/build.sh
```

The same source gives the same files. GitHub Actions rebuilds them and fails if they differ from
`dist/`. `dist/libredwg.d.mts` is the exception: it is written by hand.

Only the compressed file is kept, because the full one is larger than the 25 MiB that Cloudflare
Pages allows. The page unpacks it.

## Updating LibreDWG

A monthly check opens an issue when there is a new release. To update, in one pull request:

1. Change the commit, version text and last reviewed release in `versions.env`. `git describe --tags`
   in LibreDWG gives the version text. Use the jsmn commit that LibreDWG pins.
2. Run `build.sh`, or take `libredwg-dist` from the LibreDWG build check of the pull request.
3. Merge only when all tests pass, and the written DWG has been opened in AutoCAD with no AUDIT errors.

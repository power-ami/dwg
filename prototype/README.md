# LibreDWG prototype (30 Dec 2026)

A throwaway test of two questions for the browser DWG converter:

1. Can the LibreDWG WebAssembly build read a DWG into JSON?
2. Can LibreDWG write a usable R2000 DWG from our own JSON, in the browser too?

All sample data here is made up.

## Results

| Test | Result |
| --- | --- |
| Read DWG R14, 2000, 2004, 2007, 2010, 2013, 2018 with `@mlightcad/libredwg-web` (WebAssembly, in Node) | Works. Every version read: layers, blocks, block attributes, inserts, polylines, text. A 70-entity file reads in 30 to 150 ms. |
| JSON to DWG R2000, path A: our JSON to a `dwgadd` command file, then LibreDWG `dwgadd` | Writes a file that LibreDWG reads back (21 pile inserts, 42 attributes). The WebAssembly reader sees 0 entities in it, and libdxfrw rejects it. Layer colors can't be set through `dwgadd`. |
| JSON to DWG R2000, path B: our JSON to DXF R2000 (ezdxf here; any DXF writer), then LibreDWG `dxf2dwg` | Writes a file that both LibreDWG readers read fully (layers, 21 inserts, 42 attributes, polyline, text). libdxfrw rejects it. |
| LibreDWG writer compiled to WebAssembly (emscripten, run in Node) | Works with an 8 MB stack (`-sSTACK_SIZE=8MB`; the 64 KB default overflows). `dxf2dwg` output is byte-for-byte the same as the native build. |
| Independent check with libdxfrw (LibreCAD's DWG reader) | Rejects every R2000 DWG that LibreDWG writes, including a plain LibreDWG read-and-rewrite of LibreDWG's own sample drawing (error 12, reading objects). It reads the original sample drawings fine. |

## What this means

- Reading in the browser is ready to build on.
- Writing works in the browser, but compatibility is unproven. Path B (DXF, then `dxf2dwg`) is the better of the two. LibreDWG-written R2000 files still fail in an independent reader, so they must be opened in real CAD software (AutoCAD, DWG TrueView, BricsCAD) before the converter offers DWG output.
- The published `@mlightcad/libredwg-web` package exports reading and DWG-to-DXF only, not a DWG writer. The converter needs its own emscripten build of LibreDWG that exposes `dxf2dwg` (or the `dwg_write_file` API).
- Keep DXF as a deliverable alongside DWG: it opens everywhere.

## Files

- `samples/pile-plan.json`: a made-up pile plan in a draft `powerami.drawing/0.1` format.
- `scripts/read.mjs`: reads DWG/DXF with the WebAssembly reader and counts entities.
- `scripts/check-dxfrw.mjs`: independent DWG check with libdxfrw (WebAssembly).
- `scripts/json2dwgadd.mjs`: path A, JSON to a `dwgadd` command file.
- `scripts/pile_dxf.py`: path B, JSON to DXF R2000 with ezdxf.
- `out/pile-plan-dwgadd-r2000.dwg`: path A output.
- `out/pile-plan-dxf2dwg-r2000.dwg`: path B output.
- `out/pile-plan.dxf`: the DXF used for path B.

Open the two `out/*.dwg` files in AutoCAD, DWG TrueView or BricsCAD and check that each shows 21 piles in a 3 by 7 grid, labelled P-001 to P-021, inside a boundary.

## Rerun

```sh
npm install
node scripts/read.mjs out/*.dwg
node scripts/check-dxfrw.mjs out/*.dwg
```

The writers need LibreDWG built from source (https://github.com/LibreDWG/libredwg):

```sh
node scripts/json2dwgadd.mjs samples/pile-plan.json > out/pile-plan.dwgadd
dwgadd -o out/pile-plan-dwgadd-r2000.dwg out/pile-plan.dwgadd
python3 scripts/pile_dxf.py samples/pile-plan.json out/pile-plan.dxf
dxf2dwg --as r2000 -y -o out/pile-plan-dxf2dwg-r2000.dwg out/pile-plan.dxf
```

For WebAssembly, configure with `emconfigure ./configure --host=wasm32-unknown-emscripten --disable-shared --enable-static --disable-bindings --disable-plugins` and link the programs with `-sALLOW_MEMORY_GROWTH=1 -sNODERAWFS=1 -sSTACK_SIZE=8MB`. Building LibreDWG needs about 3 GB of memory per compile job.

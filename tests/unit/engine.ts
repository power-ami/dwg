import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Engine } from '../../src/engine/libredwg';
import { readDwg } from '../../src/read/read';

export const path = (name: string) => fileURLToPath(new URL(`../../${name}`, import.meta.url));
const binary = gunzipSync(readFileSync(path('libredwg/dist/libredwg.wasm.gz')));
const commit = /^LIBREDWG_COMMIT=(\w+)$/m.exec(readFileSync(path('libredwg/versions.env'), 'utf8'))![1]!;

/** LibreDWG's own test drawings, fetched by tests/fetch-samples.mjs. */
export const sample = (name: string) => new Uint8Array(readFileSync(path(`tests/.files/samples-${commit.slice(0, 7)}/${name}`)));
export const startEngine = () => Engine.start(binary);

export async function read(dwg: Uint8Array) {
  return readDwg(await startEngine(), dwg);
}
/** Reads a DXF by way of a DWG, as LibreDWG's DXF samples hold cases that its DWG samples do not. */
export async function readDxf(dxf: Uint8Array) {
  const engine = await startEngine();
  const { output, code } = engine.writeDwg(dxf);
  if (!output) throw new Error(`LibreDWG could not convert the DXF (${code})`);
  return readDwg(await startEngine(), output);
}

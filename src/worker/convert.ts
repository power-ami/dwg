import { Engine } from '../engine/libredwg';
import type { Problem } from '../format/check';
import type { Drawing } from '../format/types';
import { ReadError, readDwg } from '../read/read';
import { extents, type Box } from '../write/extents';
import { prepare } from '../write/prepare';
import { FormatError, writeDrawing } from '../write/write';

/** Converts one file, then the page ends this worker: a damaged file can leave bad memory behind. */

export interface Job {
  to: 'json' | 'dwg';
  engine: WebAssembly.Module;
  file: ArrayBuffer;
}
export type FailKind = ReadError['kind'] | 'not-json' | 'format' | 'crash' | 'time';
export interface Failure {
  ok: false;
  kind: FailKind;
  /** LibreDWG's error bits. */
  code?: number;
  problems?: Problem[];
}
export interface ReadDone {
  ok: true;
  to: 'json';
  drawing: Drawing;
  box: Box | null;
  noUnits: boolean;
  code: number;
}
export interface WriteDone {
  ok: true;
  to: 'dwg';
  /** As it is in the DWG, or null when the DWG did not match. */
  drawing: Drawing | null;
  dwg: Uint8Array<ArrayBuffer> | null;
  dxf: Uint8Array<ArrayBuffer>;
  units: Drawing['units'];
  notes: string[];
  differences: string[];
}
export type Outcome = Failure | ReadDone | WriteDone;

async function convert({ to, engine, file }: Job): Promise<Outcome> {
  const bytes = new Uint8Array(file);
  if (to === 'json') {
    const { drawing, code, noUnits } = readDwg(await Engine.start(engine), bytes);
    return { ok: true, to, drawing, box: extents(prepare(drawing)) ?? null, noUnits, code };
  }
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return { ok: false, kind: 'not-json' };
  }
  return { ok: true, to, units: (input as Drawing | null)?.units ?? 'unitless', ...writeDrawing(await Engine.start(engine), input) };
}

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  let outcome: Outcome;
  try {
    outcome = await convert(data);
  } catch (error) {
    if (error instanceof ReadError) outcome = { ok: false, kind: error.kind, code: error.code };
    else if (error instanceof FormatError) outcome = { ok: false, kind: 'format', problems: error.problems };
    else outcome = { ok: false, kind: 'crash' };
  }
  const files = outcome.ok && outcome.to === 'dwg' ? [outcome.dxf.buffer, ...(outcome.dwg ? [outcome.dwg.buffer] : [])] : [];
  self.postMessage(outcome, { transfer: files });
};

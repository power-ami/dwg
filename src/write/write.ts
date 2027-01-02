import { FAILED, type Engine } from '../engine/libredwg';
import { checkDrawing, type Problem } from '../format/check';
import type { Drawing } from '../format/types';
import { readDwg } from '../read/read';
import { compareDrawings } from './compare';
import { toDxf } from './dxf';
import { prepare } from './prepare';

/** The JSON does not follow the format. Nothing is written. */
export class FormatError extends Error {
  constructor(readonly problems: Problem[]) {
    super('The file does not follow the format');
  }
}

export interface WriteResult {
  dxf: Uint8Array<ArrayBuffer>;
  /** Null when no DWG could be made, or when it did not hold the same drawing as the JSON. */
  dwg: Uint8Array<ArrayBuffer> | null;
  /** The DWG, read back. */
  drawing: Drawing | null;
  /** What was changed to fit in a DWG. */
  notes: string[];
  /** Why there is no DWG. */
  differences: string[];
}

/** Our JSON to an R2000 DXF and DWG. The DWG is read back and only given when it matches. */
export function writeDrawing(engine: Engine, input: unknown): WriteResult {
  const problems = checkDrawing(input);
  if (problems.length) throw new FormatError(problems);
  const expected = prepare(input as Drawing);
  const dxf = toDxf(expected);
  const failed = (...differences: string[]): WriteResult => ({ dxf, dwg: null, drawing: null, notes: expected.notes, differences });

  const { code, output: dwg } = engine.writeDwg(expected.lineTypes.some((t) => t.texts.length > 1) ? toDxf(expected, true) : dxf);
  if (code >= FAILED || !dwg) return failed(`LibreDWG made no DWG (${code})`);
  let actual: Drawing;
  try {
    actual = readDwg(engine, dwg).drawing;
  } catch (error) {
    return failed(String(error));
  }
  const differences = compareDrawings(expected, prepare(actual));
  return differences.length ? failed(...differences) : { dxf, dwg, drawing: actual, notes: expected.notes, differences };
}

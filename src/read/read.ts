import { FAILED, type Engine } from '../engine/libredwg';
import { checkDrawing, type Problem } from '../format/check';
import type { Drawing } from '../format/types';
import type { RawDrawing } from './libredwg-json';
import { mapDrawing } from './map';

/** Why a DWG could not be read. The page turns these into its messages. */
export class ReadError extends Error {
  constructor(
    readonly kind: 'not-a-dwg' | 'unreadable' | 'broken-output',
    /** LibreDWG's error bits. */
    readonly code: number,
    readonly problems: Problem[] = [],
  ) {
    super(`The drawing could not be read (${kind}, ${code})`);
  }
}

export interface ReadResult {
  drawing: Drawing;
  /** LibreDWG's warning bits, or 0. Its own valid sample drawings can give them too. */
  code: number;
}

/** DWG to our JSON. */
export function readDwg(engine: Engine, dwg: Uint8Array): ReadResult {
  // Every DWG since 1982 starts with its version, such as AC1032.
  if (!/^(AC|MC)\d/.test(String.fromCharCode(...dwg.subarray(0, 3)))) throw new ReadError('not-a-dwg', 0);
  const { code, output } = engine.readDwg(dwg);
  if (code >= FAILED || !output) throw new ReadError('unreadable', code);

  // A damaged drawing can give broken output with only a warning code, so check all of it.
  let drawing: Drawing;
  try {
    const raw = JSON.parse(new TextDecoder().decode(output)) as RawDrawing;
    if (!raw.FILEHEADER || !raw.HEADER || !Array.isArray(raw.OBJECTS)) throw new Error('incomplete');
    drawing = mapDrawing(raw);
  } catch {
    throw new ReadError('broken-output', code);
  }
  const problems = checkDrawing(drawing);
  if (problems.length) throw new ReadError('broken-output', code, problems);
  return { drawing, code };
}

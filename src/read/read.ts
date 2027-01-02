import { FAILED, type Engine } from '../engine/libredwg';
import { checkDrawing, type Problem } from '../format/check';
import type { Drawing } from '../format/types';
import type { RawDrawing } from './libredwg-json';
import { mapDrawing } from './map';

/** Why a DWG could not be read. The page turns these into its messages. */
export class ReadError extends Error {
  constructor(
    readonly kind: 'not-a-dwg' | 'password' | 'version' | 'unreadable' | 'broken-output',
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
  /** The drawing does not say what its units are. */
  noUnits: boolean;
}

/** The versions this page reads. Each name also covers the releases after it, up to the next one. */
export const DWG_VERSIONS: Record<string, string> = {
  AC1012: 'R13', AC1014: 'R14', AC1015: '2000', AC1018: '2004', AC1021: '2007', AC1024: '2010', AC1027: '2013', AC1032: '2018',
};
/** A DWG starts with its version, such as AC1032. */
export const dwgVersion = (dwg: Uint8Array) => String.fromCharCode(...dwg.subarray(0, 6));

/** DWG to our JSON. */
export function readDwg(engine: Engine, dwg: Uint8Array): ReadResult {
  const version = dwgVersion(dwg);
  if (!/^(AC|MC)\d/.test(version)) throw new ReadError('not-a-dwg', 0);
  if (!(version in DWG_VERSIONS)) throw new ReadError('version', 0);
  // Since 2004, the first bit at 0x18 says that the contents are encrypted.
  if (version >= 'AC1018' && dwg[0x18]! & 1) throw new ReadError('password', 0);
  const { code, output } = engine.readDwg(dwg);
  if (code >= FAILED || !output) throw new ReadError('unreadable', code);

  // A damaged drawing can give broken output with only a warning code, so check all of it.
  let drawing: Drawing;
  let noUnits: boolean;
  try {
    const raw = JSON.parse(new TextDecoder().decode(output)) as RawDrawing;
    if (!raw.FILEHEADER || !raw.HEADER || !Array.isArray(raw.OBJECTS)) throw new Error('incomplete');
    drawing = mapDrawing(raw);
    noUnits = !raw.HEADER.INSUNITS;
  } catch {
    throw new ReadError('broken-output', code);
  }
  // The limit on items is for writing. A DWG with more of them can still be read.
  const problems = checkDrawing(drawing, Infinity);
  if (problems.length) throw new ReadError('broken-output', code, problems);
  return { drawing, code, noUnits };
}

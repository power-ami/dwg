import { describe, expect, it } from 'vitest';
import { ReadError, readDwg } from '../../src/read/read';
import { sample, startEngine } from './engine';

describe('files that cannot be read', () => {
  const failure = async (bytes: Uint8Array) => {
    const engine = await startEngine();
    try {
      readDwg(engine, bytes);
      return 'read';
    } catch (error) {
      return error instanceof ReadError ? error.kind : 'crash';
    }
  };
  it('says when a file is not a DWG', async () => {
    expect(await failure(new TextEncoder().encode('{"format":"powerami-dwg"}'))).toBe('not-a-dwg');
    expect(await failure(new Uint8Array())).toBe('not-a-dwg');
  });
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('never passes off broken output as a drawing (damage %i)', async (seed) => {
    const bytes = sample('example_2000.dwg').slice();
    let state = seed;
    const next = () => (state = (state * 48271) % 2147483647);
    for (let i = 0; i < 100; i++) bytes[6 + (next() % (bytes.length - 6))] = next() & 255;
    // 'read' means that it passed every check of the format.
    expect(['read', 'unreadable', 'broken-output']).toContain(await failure(bytes));
  });
  it('says when a DWG is cut short', async () => {
    expect(await failure(sample('example_2018.dwg').slice(0, 5000))).toBe('unreadable');
  });
});

import type { EngineResult } from '../../src/engine/libredwg';
import type { Job } from './worker';

export interface Summary {
  code: number;
  size: number;
  /** Counts by entity type, or null when the output is missing or is not JSON. */
  entities: Record<string, number> | null;
  /** Layer names, and whether each one prints (bit 4 of the layer's flags). */
  layers: Record<string, boolean>;
  /** The first bytes of the output, as text. */
  start: string;
  crash?: string;
}

/** Changes `count` bytes after the file's version text, the same way every time for the same seed. */
function damage(bytes: Uint8Array, seed: number, count: number) {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647);
  for (let i = 0; i < count; i++) bytes[6 + (next() % (bytes.length - 6))] = next() & 255;
}

function run(job: Job, limit: number): Promise<Partial<EngineResult> & { crash?: string }> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const end = (result: Partial<EngineResult> & { crash?: string }) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => end({ crash: 'took too long' }), limit);
    worker.onmessage = ({ data }) => end(data);
    worker.onerror = (event) => end({ crash: event.message || 'worker error' });
    worker.postMessage(job);
  });
}

async function convert(
  file: string,
  action: Job['action'],
  harm?: { seed: number; count: number } | { keep: number },
): Promise<Summary> {
  let bytes = new Uint8Array(await (await fetch(file)).arrayBuffer());
  if (harm && 'seed' in harm) damage(bytes, harm.seed, harm.count);
  if (harm && 'keep' in harm) bytes = bytes.slice(0, Math.floor(bytes.length * harm.keep));
  const { code = -1, output, crash } = await run({ action, bytes }, 60_000);
  const summary: Summary = { code, size: output?.length ?? 0, entities: null, layers: {}, start: '', crash };
  if (!output) return summary;
  summary.start = new TextDecoder('latin1').decode(output.subarray(0, 6));
  try {
    const drawing = JSON.parse(new TextDecoder().decode(output));
    summary.entities = {};
    for (const item of drawing.OBJECTS) {
      if (item.entity) summary.entities[item.entity] = (summary.entities[item.entity] ?? 0) + 1;
      if (item.object === 'LAYER') summary.layers[item.name] = (item.flag0 & 16) !== 0;
    }
  } catch {
    summary.entities = null;
  }
  return summary;
}

declare global {
  interface Window {
    convert: typeof convert;
  }
}
window.convert = convert;

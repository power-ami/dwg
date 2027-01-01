import { Engine, fetchEngine } from '../../src/engine/libredwg';
import engineUrl from '../../libredwg/dist/libredwg.wasm.gz?url';

export interface Job {
  action: 'read' | 'write' | 'round-trip';
  bytes: Uint8Array;
}

onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const engine = await Engine.start(await fetchEngine(engineUrl));
    if (data.action === 'read') return postMessage(engine.readDwg(data.bytes));
    const written = engine.writeDwg(data.bytes);
    if (data.action === 'write' || !written.output) return postMessage(written);
    postMessage(engine.readDwg(written.output));
  } catch (error) {
    postMessage({ crash: String(error) });
  }
};

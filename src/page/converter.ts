import wasmUrl from '../../libredwg/dist/libredwg.wasm.gz?url';
import { fetchEngine } from '../engine/libredwg';
import type { Job, Outcome } from '../worker/convert';
// The worker is part of the page's own script, so that nothing is loaded after a file is chosen.
import ConvertWorker from '../worker/convert?worker&inline';

export const TIME_LIMIT = 120_000;

let loading: Promise<WebAssembly.Module> | undefined;
/** Loads LibreDWG with the page, before any file is chosen. */
export function loadEngine(): Promise<WebAssembly.Module> {
  loading ??= fetchEngine(wasmUrl).then((bytes) => WebAssembly.compile(bytes));
  loading.catch(() => (loading = undefined));
  return loading;
}

/** Converts a file in a new worker. Aborting the signal ends the worker, and the promise then never settles. */
export async function convert(to: Job['to'], file: File, signal: AbortSignal): Promise<Outcome> {
  const engine = await loadEngine();
  const bytes = await file.arrayBuffer();
  return new Promise((resolve) => {
    if (signal.aborted) return;
    const worker = new ConvertWorker();
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const end = (outcome: Outcome) => {
      stop();
      resolve(outcome);
    };
    const timer = setTimeout(() => end({ ok: false, kind: 'time' }), TIME_LIMIT);
    signal.addEventListener('abort', stop);
    worker.onmessage = ({ data }: MessageEvent<Outcome>) => end(data);
    worker.onerror = () => end({ ok: false, kind: 'crash' });
    worker.onmessageerror = () => end({ ok: false, kind: 'crash' });
    worker.postMessage({ to, engine, file: bytes } satisfies Job, [bytes]);
  });
}

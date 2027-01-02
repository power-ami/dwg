import createModule, { type LibreDwgModule } from '../../libredwg/dist/libredwg.mjs';

/** From this code up, LibreDWG gave no output. Lower codes are warnings. */
export const FAILED = 128;

export interface EngineResult {
  /** LibreDWG's error bits, or 0. */
  code: number;
  /** The output, or null when there is none. It can still be broken, so check it before use. */
  output: Uint8Array<ArrayBuffer> | null;
  /** What LibreDWG said about the file. It can name things in the drawing, so never send it anywhere. */
  messages: string[];
}

const MAX_MESSAGES = 200;

/**
 * Downloads the compressed build and unpacks it. Cloudflare Pages allows 25 MiB per file and the
 * full build is larger, so only the compressed copy is served. A server may also unpack it on the
 * way, so look at the first bytes rather than trust the file name.
 */
export async function fetchEngine(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The converter could not be loaded (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const unpacked = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(unpacked).arrayBuffer());
}

/** LibreDWG in this worker. Use a new worker for each file: a damaged one can leave bad memory. */
export class Engine {
  private constructor(
    private readonly module: LibreDwgModule,
    private readonly messages: string[],
  ) {}

  static async start(wasm: Uint8Array | WebAssembly.Module): Promise<Engine> {
    const messages: string[] = [];
    const keep = (line: string) => {
      if (messages.length < MAX_MESSAGES) messages.push(line);
    };
    const source =
      wasm instanceof WebAssembly.Module
        ? {
            // Compiled once by the page, so that each worker starts at once.
            instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void) {
              void WebAssembly.instantiate(wasm, imports).then((instance) => done(instance, wasm));
            },
          }
        : { wasmBinary: wasm };
    return new Engine(await createModule({ ...source, print: keep, printErr: keep }), messages);
  }

  /** DWG to LibreDWG's own JSON. */
  readDwg(dwg: Uint8Array): EngineResult {
    return this.run('read_dwg', dwg);
  }

  /** DXF to R2000 DWG. */
  writeDwg(dxf: Uint8Array): EngineResult {
    return this.run('write_dwg', dxf);
  }

  private run(name: 'read_dwg' | 'write_dwg', input: Uint8Array): EngineResult {
    const { FS } = this.module;
    this.messages.length = 0;
    FS.writeFile('/in', input);
    const code = this.module.ccall(name, 'number', ['string', 'string'], ['/in', '/out']);
    FS.unlink('/in');
    let output: EngineResult['output'] = null;
    if (FS.analyzePath('/out').exists) {
      if (code < FAILED) output = FS.readFile('/out');
      FS.unlink('/out');
    }
    return { code, output, messages: [...this.messages] };
  }
}

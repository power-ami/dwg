/** The parts of Emscripten's module that this repo uses. Written by hand, not made by the build. */
export interface LibreDwgModule {
  ccall(name: 'read_dwg' | 'write_dwg', returns: 'number', types: ['string', 'string'], args: [string, string]): number;
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array<ArrayBuffer>;
    unlink(path: string): void;
    analyzePath(path: string): { exists: boolean };
  };
}
export default function createModule(options: {
  wasmBinary?: Uint8Array;
  instantiateWasm?: (
    imports: WebAssembly.Imports,
    done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
  ) => void;
  print?: (line: string) => void;
  printErr?: (line: string) => void;
}): Promise<LibreDwgModule>;

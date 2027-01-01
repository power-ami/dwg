# PowerAMI DWG

A web page that turns a DWG drawing into JSON, and JSON in the same format back into an R2000 DWG.
Everything happens in the browser. Drawings are never uploaded.

Version 1 is being built. So far this repo holds the converter page, the sign-in check in front of it, and the JSON format.

## Working on it

Needs Node 24.

```sh
npm ci
npx playwright install chromium firefox webkit
npm run typecheck
npm test
```

The tests download LibreDWG's public sample drawings. Only made-up drawings go in this repo.

- `libredwg/`: our browser build of LibreDWG, and how to rebuild it
- `index.html`, `src/page/`: the page. `npm run dev` runs it on your computer, without the sign-in check
- `src/worker/`: the background worker that converts one file
- `src/viewer/`: the drawing viewer
- `docs/format.md`: the JSON format, with a JSON Schema and an example file
- `docs/cad-standard.md`: the PowerAMI CAD standard. After a change, `npm run cad-standard` makes its PDF again
- `format.html`, `cad-standard.html`, `src/site/`: the two pages and plot tables that the build makes from those files
- `src/format/`: the format's types and checks
- `src/read/`: DWG to our JSON
- `src/write/`: our JSON to an R2000 DXF and DWG, and the check that reads the DWG back
- `functions/`, `src/access/`: the sign-in check, see `docs/deploy.md`
- `src/engine/`: loads that build and calls it
- `tests/`: unit tests, tests in Chromium, Firefox and WebKit, and a check of our DWG files with a second
  reader, ACadSharp (`npm run test:acadsharp`, needs .NET 10). `npm run test:size` converts the largest files
  the page takes, in those browsers and Edge

## License

GPL-3.0. See `LICENSE` and `NOTICES.md`. JSON files made with the page are your own.

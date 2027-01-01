# PowerAMI DWG

A web page that turns a DWG drawing into JSON, and JSON in the same format back into an R2000 DWG.
Everything happens in the browser. Drawings are never uploaded.

Version 1 is being built. So far this repo holds the browser build of LibreDWG, the JSON format, and reading a DWG into it.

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
- `docs/format.md`: the JSON format, with a JSON Schema and an example file
- `src/format/`: the format's types and checks
- `src/read/`: LibreDWG's JSON to ours
- `src/engine/`: loads that build and calls it
- `tests/`: unit tests, and tests in Chromium, Firefox and WebKit

## License

GPL-3.0. See `LICENSE` and `NOTICES.md`. JSON files made with the page are your own.

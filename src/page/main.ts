import { MAX_ITEMS } from '../format/check';
import { toFile } from '../format/file';
import type { Drawing, Units } from '../format/types';
import { DWG_VERSIONS, dwgVersion } from '../read/read';
import type { Failure, Job, ReadDone, WriteDone } from '../worker/convert';
import { convert, loadEngine, TIME_LIMIT } from './converter';
import { button, card, copy, h, note, rows, save } from './dom';
import { createViewer } from '../viewer/viewer';
import { contents, count, items, leftOut, megabytes, range, summary, UNIT_NAMES, versionName } from './words';

type To = Job['to'];
const LIMITS: Record<To, number> = { json: 20 * 1024 * 1024, dwg: 60 * 1024 * 1024 };
const SOURCE: Record<To, string> = { json: 'DWG', dwg: 'JSON' };

const view = document.querySelector<HTMLDivElement>('#view')!;
const input = document.querySelector<HTMLInputElement>('#file')!;
const radios = [...document.querySelectorAll<HTMLInputElement>('input[name=to]')];
const direction = () => radios.find((r) => r.checked)!.value as To;

let working: AbortController | undefined;

function show(...content: HTMLElement[]) {
  view.replaceChildren(h('div', { className: 'stack' }, ...content));
  // Keyboards and screen readers go on from the new heading.
  view.querySelector<HTMLElement>('h2[tabindex]')?.focus({ preventScroll: true });
}

function start() {
  working?.abort();
  working = undefined;
  const to = direction();
  input.accept = to === 'json' ? '.dwg' : '.json,application/json';
  const text =
    to === 'json'
      ? `Up to ${megabytes(LIMITS.json)}, AutoCAD R13 to 2018 format.`
      : `In the documented format, up to ${megabytes(LIMITS.dwg)} and ${count(MAX_ITEMS)} items.`;
  view.replaceChildren(
    h('div', { className: 'drop' }, h('h2', {}, `Drop a ${SOURCE[to]} file here`), h('p', {}, text), button('Choose a file', () => input.click(), 'main-button large')),
  );
}
const another = (text = 'Convert another file', look = 'plain') =>
  button(text, () => {
    start();
    view.querySelector('button')?.focus();
  }, look);

const baseName = (file: File) => file.name.replace(/\.(dwg|json)$/i, '') || 'drawing';

async function open(file: File) {
  const to = direction();
  // A new file always takes the place of the one before, also when the new one cannot be used.
  working?.abort();
  working = undefined;
  if (!file.size) return fail(to, file, { ok: false, kind: 'unreadable' });
  if (file.size > LIMITS[to])
    return show(
      card(`This ${SOURCE[to]} is too large`, null,
        note(`${file.name} is ${megabytes(file.size)}`, `The limit is ${megabytes(LIMITS[to])}. ${to === 'json' ? 'Remove what you do not need, or split the drawing, and try again.' : 'Split it into smaller files and try again.'}`, true),
        h('div', { className: 'row' }, another('Try another file', 'main-button'))),
    );
  const job = (working = new AbortController());
  const busy = h('button', { type: 'button', className: 'button main-button', aria: { disabled: 'true' } }, h('span', { className: 'spinner' }), 'Converting');
  show(
    card(`Converting ${file.name}`, null,
      h('p', { className: 'muted' }, `${to === 'json' ? 'Reading the drawing.' : 'Writing the drawing, then reading it back to check it.'} Large files can take up to a minute.`),
      h('div', { className: 'row' }, busy, another('Cancel', ''))),
  );
  let outcome;
  let version = '';
  try {
    if (to === 'json') version = dwgVersion(new Uint8Array(await file.slice(0, 6).arrayBuffer()));
    outcome = await convert(to, file, job.signal);
  } catch {
    if (job.signal.aborted) return;
    return show(
      card('The converter could not be loaded', null,
        note(null, 'Check your connection, then reload the page and try again.', true),
        h('div', { className: 'row' }, button('Reload the page', () => location.reload(), 'main-button'))),
    );
  }
  if (job.signal.aborted) return;
  working = undefined;
  if (!outcome.ok) fail(to, file, outcome, version);
  else if (outcome.to === 'dwg') written(file, outcome);
  else if (outcome.noUnits) askUnits(file, outcome);
  else wasRead(file, outcome);
}

/** The drawing in the viewer. If that fails, the rest of the page still works. */
function drawingCard(drawing: Drawing) {
  const body = h('div', {}, h('p', { className: 'muted' }, 'Preparing the drawing.'));
  const failed = () => body.replaceChildren(note('The drawing cannot be shown here', 'The conversion itself worked, and the download is not affected.'));
  // After the page has shown the result, because a large drawing takes a moment.
  setTimeout(() => {
    try {
      body.replaceChildren(createViewer(drawing, failed));
    } catch (error) {
      console.error(error);
      failed();
    }
  }, 50);
  const section = card('Drawing', null, body);
  section.classList.add('broad');
  return section;
}

function askUnits(file: File, done: ReadDone) {
  const select = h('select', {}, ...(['ft', 'us-ft', 'in', 'm', 'cm', 'mm', 'unitless'] as Units[]).map((u) => h('option', { value: u }, u === 'unitless' ? 'Leave without units' : UNIT_NAMES[u])));
  const go = () => {
    done.drawing.units = select.value as Units;
    if (done.drawing.source) done.drawing.source.unitsFrom = 'user';
    wasRead(file, done, picture);
  };
  const picture = drawingCard(done.drawing);
  show(
    card('This drawing has no units', null,
      h('label', { className: 'field' }, h('span', {}, 'Units it was drawn in'), select, h('small', {}, 'The numbers do not change, only the label.')),
      h('div', { className: 'row' }, button('Continue', go, 'main-button'), another())),
    picture,
  );
}

function wasRead(file: File, { drawing, box, code }: ReadDone, picture = drawingCard(drawing)) {
  const name = `${baseName(file)}.json`;
  const facts: [string, string][] = [
    ['Drawing version', versionName(drawing.source?.dwgVersion ?? '')],
    ['Units', UNIT_NAMES[drawing.units]],
  ];
  if (box) facts.push(['East', range(box, 0)], ['North', range(box, 1)]);
  const notes = [...(drawing.warnings ?? [])];
  if (code) notes.push(`LibreDWG gave warning ${code} while reading. Many good drawings cause one, but check the result`);
  const left = leftOut(drawing);
  let text: string | undefined;
  const json = () => (text ??= toFile(drawing));
  show(
    card(name, 'Ready',
      rows('Drawing', facts),
      h('div', { className: 'row' },
        button('Download JSON', () => save(name, [json()], 'application/json'), 'main-button'),
        button('Copy JSON', (event) => void copy(event, json())),
        another())),
    picture,
    card('What was read', null,
      rows('What was read', contents(drawing)),
      left.total > 0 && note(`${items(left.total, 'item')} ${left.total === 1 ? 'was' : 'were'} left out`, `${left.text} The JSON lists them under “skipped”.`),
      notes.length > 0 && note('Check these', notes)),
  );
}

function written(file: File, { dwg, dxf, drawing, units, notes, differences }: WriteDone) {
  const name = baseName(file);
  const saveDxf = () => save(`${name}.dxf`, [dxf], 'image/vnd.dxf');
  const changed = notes.length > 0 && note('Changed to fit in a DWG', notes);
  if (!dwg || !drawing)
    return show(
      card('The DWG did not match the JSON', null,
        note('No DWG is offered', 'The DWG was read back and did not hold the same drawing. The DXF holds the same drawing and opens in most CAD programs.', true),
        changed,
        h('div', { className: 'row' },
          button('Download DXF', saveDxf, 'main-button'),
          button('Copy error details', (event) => void copy(event, details('dwg', 'mismatch', `${differences.length} differences`))),
          another())),
    );
  const all = drawing.entities.length;
  const sheets = drawing.layouts?.length ?? 0;
  show(
    card(`${name}.dwg`, 'Ready',
      rows('Result', [
        ['Format', 'DWG R2000 (AC1015)'],
        ['Units', UNIT_NAMES[units]],
        ['Written', summary(drawing)],
        ['Read back and compared', all === 1 && !sheets ? 'The item matches the JSON' : `All ${count(all)} items${sheets ? ` and ${items(sheets, 'sheet')}` : ''} match the JSON`],
      ]),
      units === 'us-ft' &&
        note('The DWG is labelled feet, not US survey feet', 'This DWG version has no label for US survey feet. The numbers are unchanged, so set the units in your CAD program before you use its coordinates.'),
      changed,
      note(null, 'Open the DWG in your CAD program and check it before you send it.'),
      h('div', { className: 'row' },
        button('Download DWG', () => save(`${name}.dwg`, [dwg], 'image/vnd.dwg'), 'main-button'),
        button('Download DXF instead', saveDxf),
        another())),
    drawingCard(drawing),
  );
}

/** Never holds the file's name or anything from the drawing. */
const details = (to: To, kind: string, more = '') =>
  [`${SOURCE[to]} to ${to.toUpperCase()}: ${kind}`, more, __BUILD__, navigator.userAgent].filter(Boolean).join('\n');

function fail(to: To, file: File, { kind, code, problems = [] }: Failure, version = '') {
  const known = version in DWG_VERSIONS;
  const repair = 'Open it in your CAD program, run a recover or audit, save it again and retry.';
  if (kind === 'format' && problems.length === 1 && problems[0]!.path === 'units' && problems[0]!.message === 'is missing')
    return show(
      card('This JSON has no units', null,
        note('“units” is missing', 'Add it to the file, for example "units": "ft", and try again.', true),
        h('div', { className: 'row' }, another('Try another file', 'main-button'))),
    );
  const messages: Record<Failure['kind'], [string, string | string[]]> = {
    'not-a-dwg': [`${file.name} is not a DWG`, 'Choose a drawing saved as DWG. For a DXF, save it as DWG in your CAD program first.'],
    version: [`${file.name} is in a DWG version this page does not know`, `Its version is ${version}. Save it as an AutoCAD 2018 drawing and try again.`],
    password: [`${file.name} is password-protected`, `Save it without a password in your CAD program and try again.${known ? ` It is an ${versionName(version)} drawing.` : ''}`],
    unreadable: [`${file.name} ${file.size ? 'looks damaged or cut short' : 'is empty'}`, file.size ? repair : 'Choose another file.'],
    'broken-output': [`${file.name} looks damaged`, `Only part of it could be read, so no JSON was made. ${repair}`],
    'not-json': [`${file.name} is not a JSON file`, 'The file could not be read as JSON. Check that it is complete and saved as UTF-8.'],
    format: [`${file.name} does not follow the format`, problems.map((p) => `${p.path ? `${p.path} ` : ''}${p.message}.`)],
    time: ['The conversion took too long', `It was stopped after ${TIME_LIMIT / 60_000} minutes. The drawing is too large or complex for this page. Split it and try again.`],
    crash: ['The conversion stopped', 'The drawing is too large or complex for this page, or it is damaged. Split or repair it and try again.'],
  };
  const [title, text] = messages[kind];
  const body = note(title, text, true);
  if (kind === 'format') body.append(h('p', {}, h('a', { href: '/format' }, 'See the JSON format')));
  show(
    card(to === 'json' ? 'The drawing could not be read' : 'No DWG was made', null, body,
      h('div', { className: 'row' },
        another('Try another file', 'main-button'),
        button('Copy error details', (event) =>
          void copy(event, details(to, kind, [code !== undefined && `LibreDWG code ${code}`, known && `DWG version ${version}`, problems.length > 0 && items(problems.length, 'problem')].filter(Boolean).join(', ')))))),
  );
}

input.addEventListener('change', () => {
  const [file] = input.files ?? [];
  input.value = '';
  if (file) void open(file);
});
for (const radio of radios) radio.addEventListener('change', start);

// A file can be dropped anywhere. Without this, the browser would open it in place of the page.
for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
  document.addEventListener(type, (event) => {
    event.preventDefault();
    document.body.classList.toggle('dragging', type === 'dragover' || type === 'dragenter');
    if (type !== 'drop') return;
    const [file] = event.dataTransfer?.files ?? [];
    if (!file) return;
    // Dropping the other kind of file switches the direction.
    const to: To | undefined = /\.dwg$/i.test(file.name) ? 'json' : /\.json$/i.test(file.name) ? 'dwg' : undefined;
    const radio = radios.find((r) => r.value === to);
    if (radio) radio.checked = true;
    void open(file);
  });

// Load everything now, so that the page needs no network once a file is chosen.
void loadEngine().catch(() => undefined);
for (const font of document.fonts) void font.load().catch(() => undefined);
start();

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { plotTable, standardLayers, standardVersion } from '../../src/site/cad-standard';
import { cells, readDocument, sectionsHtml } from '../../src/site/markdown';
import { path } from './engine';

const file = (name: string) => readFileSync(path(name), 'utf8');
const standard = file('docs/cad-standard.md');
const format = file('docs/format.md');

/** The words of a page, without its tags. */
const shown = (html: string) => html.replace(/<[^>]+>/g, ' ').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
/** Without spaces, and without the marks around code. */
const squeeze = (text: string) => text.replace(/[\s`]+/g, '');
/** The text of a document in the pieces that stay together: paragraphs, list items and table cells. */
const pieces = (source: string) =>
  source
    .replace(/```\w*/g, '')
    .split(/\n(?=\n|- |\d+\. |\||## )/)
    .flatMap((block) => (block.trim().startsWith('|') ? cells(block.trim()) : [block]))
    .map((text) => squeeze(text.replace(/^\s*(#+ |- |\d+\. )/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|(?<!\d)\*(?=\w)|(?<=[\w.])\*(?!\d)|\\(?=_)/g, '')))
    .filter((text) => text && !/^:?-+:?$/.test(text));

describe('the CAD standard', () => {
  const page = readDocument(standard, (to) => to);
  const html = `${page.title}, version ${page.version} ${page.intro.join(' ')} ${sectionsHtml(page)}`;
  it('is version 1.1 with 58 layers and two of AutoCAD', () => {
    expect(standardVersion(standard)).toBe('1.1');
    expect(standardLayers(standard)).toHaveLength(60);
  });
  it('is on the page word for word', () => {
    const text = squeeze(shown(html));
    expect(pieces(standard).filter((piece) => !text.includes(piece))).toEqual([]);
  });
  it('is in the PDF word for word, with the same version', () => {
    const pdf = path(`docs/cad-standard/PowerAMI-CAD-standard-${page.version}.pdf`);
    expect(existsSync(pdf)).toBe(true);
    const pages = execFileSync('pdftotext', ['-raw', pdf, '-'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\f');
    expect(pages[0]).toContain(`PowerAMI CAD standard, version ${page.version}`);
    const text = squeeze(pages.map((p) => p.replace(/PowerAMI CAD standard, version [\d.]+\s+\d+ of \d+\s*$/, '')).join(' '));
    expect(pieces(standard).filter((piece) => !text.includes(piece))).toEqual([]);
  });
});

describe.each([['MONO', true], ['COLOR', false]] as const)('POWERAMI-%s.ctb', (_, mono) => {
  const bytes = plotTable(standard, mono);
  const text = inflateSync(bytes.subarray(bytes.indexOf('pmzlibcodec') + 11 + 12)).toString('latin1');
  const weights = [.../custom_lineweight_table\{\n([\s\S]*?)\}/.exec(text)![1]!.matchAll(/=([\d.]+)/g)].map((m) => Number(m[1]));
  const style = (color: number) => new RegExp(`\\n ${color - 1}\\{\\n([\\s\\S]*?)\\n \\}`).exec(text)![1]!;
  it('gives every layer its weight, however a program counts the rows', () => {
    for (const { name, color, weight } of standardLayers(standard)) {
      const row = Number(/lineweight=(\d+)/.exec(style(color))![1]);
      expect([name, weights[row], weights[row - 1]]).toEqual([name, weight, weight]);
    }
  });
  it(mono ? 'plots black, and keeps the grays' : 'plots in color', () => {
    for (const { color } of standardLayers(standard)) expect(style(color).includes('color=-16777216')).toBe(mono && color < 250);
  });
});

describe('the format page', () => {
  it('shows all of docs/format.md', () => {
    const page = readDocument(format, (to) => to);
    const text = squeeze(shown(`${page.title}, version ${page.version} ${page.intro.join(' ')} ${sectionsHtml(page)}`));
    expect(pieces(format).filter((piece) => !text.includes(piece))).toEqual([]);
  });
  it('describes every field the page accepts', () => {
    const fields = new Set<string>();
    JSON.parse(file('docs/powerami-dwg-1.0.schema.json'), (key, value) => {
      if (key === 'properties') for (const name of Object.keys(value)) fields.add(name);
      return value;
    });
    expect(fields.size).toBeGreaterThan(50);
    expect([...fields].filter((name) => !format.includes(`\`${name}\``))).toEqual([]);
  });
});

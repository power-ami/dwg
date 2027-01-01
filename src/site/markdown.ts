import { cssColor } from './aci.ts';

/** Turns the Markdown that our own two documents use into HTML. It is not a general Markdown reader. */

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function inline(text: string, link: (to: string) => string): string {
  return text
    .split(/(`` .+? ``|`[^`]+`)/g)
    .map((part, i) => {
      if (i % 2) return `<code>${escape(part.startsWith('``') ? part.slice(3, -3) : part.slice(1, -1))}</code>`;
      return escape(part)
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, to: string) => `<a href="${link(to)}">${label}</a>`)
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/\*([^*]+)\*/g, '<i>$1</i>')
        .replace(/\\([_*[\]])/g, '$1');
    })
    .join('');
}

export const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const cells = (row: string) => row.slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim());

/** Splits text into blocks at blank lines, but not inside a fence. */
const blocksOf = (text: string) => text.trim().match(/```[\s\S]*?```|(?:(?!```)[^\n]+(?:\n|$))+/g)?.map((b) => b.trim()) ?? [];
/** Puts wrapped lines of a list item back together. */
const itemsOf = (block: string, mark: RegExp) =>
  block.split('\n').reduce<string[]>((items, line) => {
    if (mark.test(line)) items.push(line.replace(mark, ''));
    else items[items.length - 1] += ` ${line.trim()}`;
    return items;
  }, []);

function table(block: string, name: string, text: (t: string) => string): string {
  const [head, , ...rows] = block.split('\n');
  const heads = cells(head!);
  const color = heads.indexOf('Colour');
  const layers = heads[0] === 'Layer';
  const cell = (value: string, i: number) => {
    // A picture, not a style, because the page's security policy allows no styles in the HTML.
    const body =
      i === color && /^\d+$/.test(value)
        ? `<span class="swatch"><svg viewBox="0 0 1 1" aria-hidden="true"><rect width="1" height="1" fill="${cssColor(+value)}"/></svg>${value}</span>`
        : layers && i === 0 ? `<code>${escape(value.replaceAll('\\_', '_'))}</code>` : text(value);
    return i ? `<td>${body}</td>` : `<th scope="row">${body}</th>`;
  };
  const html = `<div class="scroll" tabindex="0" role="region" aria-label="${escape(name)} table"><table class="grid${heads.length > 3 ? ' wide' : ''}"><thead><tr>${heads.map((h) => `<th scope="col">${text(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${cells(row).map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (!layers) return html;
  return `<div class="stack" data-filter><input type="search" class="input" aria-label="Filter layers" placeholder="Filter layers, such as fence">${html}<p class="muted" data-none hidden>No layer matches.</p><p class="small muted">The colour squares are calculated from AutoCAD’s colour numbers. They have not been checked in AutoCAD yet.</p></div>`;
}

export interface Section { id: string; title: string; html: string }
export interface Document { title: string; version: string; intro: string[]; sections: Section[] }

/** `link` turns the address of a file beside the document into its address on the site. */
export function readDocument(source: string, link: (to: string) => string): Document {
  const text = (t: string) => inline(t.replaceAll('\n', ' '), link);
  const html = (block: string, name: string): string => {
    if (block.startsWith('```')) return `<pre tabindex="0">${escape(block.replace(/^```\w*\n|\n```$/g, ''))}</pre>`;
    if (block.startsWith('|')) return table(block, name, text);
    if (block.startsWith('- ')) return `<ul>${itemsOf(block, /^- /).map((i) => `<li>${text(i)}</li>`).join('')}</ul>`;
    if (/^\d+\. /.test(block)) return `<ol>${itemsOf(block, /^\d+\. /).map((i) => `<li>${text(i)}</li>`).join('')}</ol>`;
    if (/^\*\*[^*]+\*\*$/.test(block)) return `<h3>${text(block.slice(2, -2))}</h3>`;
    return `<p>${text(block)}</p>`;
  };
  const [top, ...rest] = source.split(/\n## /);
  const [heading, ...intro] = blocksOf(top!);
  const [, title, version] = /^# (.+), version ([\d.]+)$/.exec(heading!)!;
  return {
    title: title!,
    version: version!,
    intro: intro.map(text),
    sections: rest.map((section) => {
      const end = section.indexOf('\n');
      const name = section.slice(0, end);
      return { id: slug(name), title: name, html: blocksOf(section.slice(end)).map((b) => html(b, name)).join('\n') };
    }),
  };
}

/** The links to the sections, and a card for each. */
export const sectionsHtml = ({ sections }: Document) =>
  `<nav class="contents" aria-label="On this page">${sections.map((s) => `<a href="#${s.id}">${escape(s.title)}</a>`).join('')}</nav>\n${sections
    .map((s) => `<section class="card text" aria-labelledby="${s.id}"><h2 id="${s.id}">${escape(s.title)}</h2>${s.html}</section>`)
    .join('\n')}`;

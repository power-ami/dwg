// Makes the PDF of the CAD standard from docs/cad-standard.md and its layer sheet: npm run cad-standard
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const src = fs.readFileSync(here('docs/cad-standard.md'), 'utf8');
const version = /version ([\d.]+)/.exec(src)[1];
const sheet = here('docs/cad-standard/layers-sheet.png');
const out = process.argv[2] ?? here(`docs/cad-standard/PowerAMI-CAD-standard-${version}.pdf`);
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inl = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/\\_/g, '_')
// AutoCAD color number to RGB, calculated
const GREY = { 250: 51, 251: 102, 252: 102, 253: 153, 254: 204 }
const aci = (n) => { if (GREY[n]) return `rgb(${GREY[n]},${GREY[n]},${GREY[n]})`; const top = [255, 165, 127, 76, 38][Math.floor((n % 10) / 2)], low = n % 2 ? top / 2 : 0, h = (Math.floor(n / 10) - 1) / 4, f = (k) => { const q = (k + h) % 6; return Math.round(low + (top - low) * (1 - Math.max(0, Math.min(q, 4 - q, 1)))) }; return `rgb(${f(5)},${f(3)},${f(1)})` }
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const toc = []
const html = src.trim().split(/\n{2,}/).slice(1).map((b) => {
  const l = b.split('\n')
  if (b.startsWith('## ')) { const t = b.slice(3); toc.push(t); return `<h2 id="${slug(t)}">${inl(t)}</h2>` }
  if (b.startsWith('|')) {
    const cells = (r) => r.slice(1, -1).split('|').map((c) => c.trim()), head = cells(l[0]), col = head.indexOf('Colour'), core = head[0] === 'Layer'
    const body = l.slice(2).map(cells).map((r) => `<tr>${r.map((c, i) => `<td${(i === col && /^\d+$/.test(c)) || /^[\d–]+$/.test(c) || /^(TXT|CULV|POLE|INV|ANNO|CMB|TRK|RACK)-[A-Z0-9-]+$/.test(c) ? ' class="nw"' : ''}>${i === col && /^\d+$/.test(c) ? `<span class="sw" style="background:${aci(+c)}"></span>${c}` : core && !i ? `<code>${c}</code>` : inl(c)}</td>`).join('')}</tr>`).join('')
    return `<table><thead><tr>${head.map((h) => `<th>${inl(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>` + (core ? '<p class="note">The colour squares are calculated from AutoCAD’s colour numbers. They have not been checked in AutoCAD yet.</p>' : '')
  }
  if (b.startsWith('- ')) return `<ul>${l.map((x) => `<li>${inl(x.slice(2))}</li>`).join('')}</ul>`
  if (/^\d+\. /.test(b)) return `<ol>${l.map((x) => `<li>${inl(x.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`
  if (/^\*\*[^*]+\*\*$/.test(b)) return `<h3>${inl(b.slice(2, -2))}</h3>`
  return `<p>${inl(b)}</p>`
})
const i = html.findIndex((x) => x.startsWith('<h2'))
const face = (subset, range) =>
  `@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${fs.readFileSync(here(`node_modules/@fontsource-variable/inter/files/inter-${subset}-wght-normal.woff2`)).toString('base64')});unicode-range:${range}}`;
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><title>PowerAMI CAD standard, version ${version}</title><style>
${face('latin-ext', 'U+100-2AF,U+2C60-2C7F')}${face('latin', 'U+0-FF,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215')}
@page{size:8.5in 11in;margin:.8in .8in .85in;@bottom-left{content:"PowerAMI CAD standard, version ${version}";font:8pt Inter;color:#666}@bottom-right{content:counter(page) " of " counter(pages);font:8pt Inter;color:#666}}
@page sheet{size:11in 17in;margin:.4in .5in .7in}
body{font:9.5pt/1.5 Inter,Arial,sans-serif;color:#151515;margin:0}h1{font-size:26pt;line-height:1.15;letter-spacing:-.02em;margin:0 0 6pt}h2{font-size:15pt;letter-spacing:-.01em;margin:22pt 0 6pt;break-after:avoid}h3{font-size:10.5pt;margin:12pt 0 4pt;break-after:avoid}b,h1,h2,h3,th{font-weight:600}
p,ul,ol{margin:0 0 7pt}ul,ol{padding-left:15pt}li{margin-bottom:3pt}li,tr{break-inside:avoid}tbody tr:nth-child(-n+2){break-after:avoid}.nw{white-space:nowrap}p{orphans:3;widows:3}code{font:8.5pt "DejaVu Sans Mono",monospace;overflow-wrap:anywhere}td:first-child code{white-space:nowrap}
table{border-collapse:collapse;width:100%;margin:4pt 0 10pt;font-size:8.5pt;line-height:1.4}th,td{text-align:left;vertical-align:top;padding:3.5pt 8pt 3.5pt 0;border-bottom:.5pt solid #d5d5d2}th{border-bottom:1pt solid #555}thead{display:table-header-group}
.sw{display:inline-block;width:8pt;height:8pt;border-radius:1.5pt;margin-right:4pt;vertical-align:-1pt}.note{color:#555;font-size:8.5pt}.toc{columns:2;list-style:none;padding:0;margin:12pt 0 0}.toc a{color:inherit;text-decoration:none;border-bottom:.5pt solid #999}
.sheet{page:sheet;break-before:page}.sheet img{width:100%;max-height:15.4in;object-fit:contain;display:block}*{print-color-adjust:exact}
</style><h1>PowerAMI CAD standard, version ${version}</h1>${html.slice(0, i).join('')}<ul class="toc">${toc.map((t) => `<li><a href="#${slug(t)}">${inl(t)}</a></li>`).join('')}<li><a href="#layer-sheet">Layer sheet</a></li></ul>${html.slice(i).join('')}
<section class="sheet"><h2 id="layer-sheet" style="margin-top:0">Layer sheet</h2><img alt="Every layer with its color, weight and line type" src="data:image/png;base64,${fs.readFileSync(sheet).toString('base64')}"></section></html>`
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }), p = await b.newPage(); await p.setContent(page); await p.evaluate(() => document.fonts.ready)
await p.pdf({ path: out, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true }); await b.close()

import type { Drawing, Entity, Layout, LineWeight, Units, Viewport } from '../format/types';
import { button, h } from '../page/dom';
import { count, items, named } from '../page/words';
import { blockContents, Scene, screenColor, type Contents, type Item, type Mark } from './scene';
import { View } from './view';

/** The drawing with its tools: Find, zoom, full screen, layers, blocks and details of what is clicked. */

const NAMES: Record<(Entity | Viewport)['type'], string> = {
  line: 'Line', polyline: 'Polyline', circle: 'Circle', arc: 'Arc', point: 'Point', text: 'Text', mtext: 'Text', insert: 'Block', viewport: 'Viewport',
};
const exact = new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const weight = (w: LineWeight) => (typeof w === 'number' ? `${w.toFixed(2)} mm` : 'default thickness');
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);

const INCHES: Partial<Record<Units, number>> = { in: 1, ft: 12, 'us-ft': 12, mm: 1 / 25.4, cm: 1 / 2.54, m: 1 / 0.0254 };
/** The scale of a viewport, such as 1:250. */
function ratio(drawing: Drawing, paper: Layout['paper'], e: Viewport) {
  const unit = INCHES[drawing.units];
  if (!unit) return 'scale unknown';
  const n = (e.viewHeight * unit) / (e.height * INCHES[paper.unit]!);
  const short = (v: number) => v.toLocaleString('en-US', { maximumSignificantDigits: 4 });
  return n >= 1 ? `1:${short(n)}` : `${short(1 / n)}:1`;
}

interface Options {
  contents?: Contents;
  /** The button for full screen. */
  full: () => HTMLButtonElement;
  /** For a block in its own window: its base point, and what opens the blocks inside it. */
  block?: { base: readonly number[]; open: (name: string) => void };
}

/** The drawing, with a tab for the model and for each sheet. `failed` is called when it cannot be shown after all. */
export function createViewer(drawing: Drawing, failed: () => void): HTMLElement {
  const shell = h('div', { className: 'viewer-shell' });
  const full = fullScreen(shell);
  const fail = () => {
    full.close();
    failed();
  };
  const views = [createTools(drawing, fail, { full: full.button })];
  let model: Scene | undefined;
  const sheets = drawing.layouts ?? [];
  const show = (n: number) => {
    try {
      const { paper, entities, skipped } = sheets[n - 1] ?? {};
      views[n] ??= createTools(drawing, fail, { full: full.button, contents: { paper, entities: entities!, skipped, model: (model ??= new Scene(drawing)) } });
    } catch (error) {
      console.error(error);
      return fail();
    }
    shell.lastElementChild!.replaceWith(views[n]!);
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === n)));
  };
  const tabs = ['Model', ...sheets.map((s) => s.name)].map((name, n) => button(name, () => show(n), 'small-button'));
  tabs[0]!.setAttribute('aria-pressed', 'true');
  if (sheets.length) shell.append(h('div', { className: 'tools', role: 'group', aria: { label: 'Model and sheets' } }, ...tabs));
  shell.append(views[0]!);
  return shell;
}

/** Full screen: an element moves into a window of its own, and back. */
function fullScreen(element: HTMLElement) {
  const buttons: HTMLButtonElement[] = [];
  let big: HTMLDialogElement | null = null;
  const focus = () => buttons.find((b) => b.isConnected)?.focus({ preventScroll: true });
  const name = (text: string) => buttons.forEach((b) => (b.textContent = text));
  const toggle = () => {
    if (big) return big.close();
    const gap = h('div', { className: 'gap' });
    element.replaceWith(gap);
    big = h('dialog', {
      className: 'full', aria: { label: 'Drawing, full screen' },
      onclose: () => {
        gap.replaceWith(element);
        big!.remove();
        big = null;
        name('Full screen');
        focus();
      },
    }, element);
    document.body.append(big);
    name('Exit full screen');
    big.showModal();
    focus();
  };
  return {
    close: () => big?.close(),
    button: () => {
      const made = button(big ? 'Exit full screen' : 'Full screen', toggle, 'small-button');
      buttons.push(made);
      return made;
    },
  };
}

function createTools(drawing: Drawing, failed: () => void, { contents, block, full }: Options): HTMLElement {
  const scene = new Scene(drawing, contents);
  const paper = contents?.paper;
  const flat = !!(block || paper);
  const [ox, oy] = scene.origin;
  const axes = flat ? ['X', 'Y'] : ['East', 'North'];
  const open = block?.open ?? ((name: string) => openBlock(drawing, name, contents));

  const canvas = h('canvas', {
    tabIndex: 0, role: 'img',
    aria: { label: `Drawing with ${items(scene.items.length, 'item')}. Arrow keys move it, plus and minus zoom, 0 fits it, and Enter selects what is in the middle.` },
  });
  const view = new View(canvas, scene);
  if (block) view.base = [block.base[0]! - ox, block.base[1]! - oy];

  // Details of what is selected
  const details = h('div', { className: 'picked', aria: { live: 'polite' } });
  const place = (x: number, y: number) => `${axes[0]} ${exact.format(x)}, ${flat ? axes[1] : 'north'} ${exact.format(y)}`;
  const facts = (found: Item | Mark): string[] => {
    if ('at' in found) return [capital(named(found.type)[0]), `Left out of the JSON: ${found.reason}`, place(found.at[0] + ox, found.at[1] + oy)];
    const { entity: e, layer, tag } = found;
    const on = scene.layers[layer]!;
    const [x, y] = scene.start(e);
    const list = [tag !== undefined ? `Attribute ${tag}` : e.type === 'insert' ? `Block ${e.block}` : NAMES[e.type], `Layer ${on.name}`, place(x, y)];
    if (e.type === 'insert') list.push(...(e.attributes ?? []).map((a) => `${a.tag} ${a.value}`));
    else if (e.type === 'text' || e.type === 'mtext') list.push(`Font ${scene.fontOf(e.style)}`);
    else if (e.type === 'viewport') {
      const hidden = e.hiddenLayers ?? [];
      list.push(`Scale ${paper ? ratio(drawing, paper, e) : 'unknown'}${e.twist ? `, turned ${e.twist}°` : ''}${hidden.length ? `, hides ${hidden.join(', ')}` : ''}`);
    } else if (e.type !== 'point') {
      const follow = (value: string | number | undefined) => value === undefined || String(value).toLowerCase() === 'bylayer';
      const lineType = follow(e.lineType) ? on.lineType : e.lineType!;
      const thickness = follow(e.lineWeight) ? on.lineWeight : e.lineWeight!;
      list.push(`${/^byblock$/i.test(lineType) ? 'line type from the block' : lineType}, ${thickness === 'byBlock' ? 'thickness from the block' : weight(thickness)}`);
      if (e.type === 'polyline' && e.width) list.push(`${e.width} wide`);
    }
    return list;
  };
  const choose = (found: Item | Mark | null, go = false) => {
    view.choose(found, go);
    if (!found) return details.replaceChildren();
    const [what, ...rest] = facts(found);
    const name = 'entity' in found && found.entity.type === 'insert' ? found.entity.block : null;
    details.replaceChildren(h('strong', {}, what), ...rest.map((text) => h('span', {}, text)), ...(name !== null ? [button('Open block', () => open(name), 'small-button')] : []));
  };

  // Layers
  const rows = scene.layers.map((layer) => {
    const color = h('i', {});
    color.style.background = screenColor(layer.color);
    const box = h('input', { type: 'checkbox', checked: layer.on, onchange: () => setLayers((l) => (l === layer ? box.checked : l.on)) });
    return {
      layer, box,
      row: h('li', {},
        h('label', { className: 'check' }, box,
          h('span', {}, h('span', { className: 'layer' }, color, layer.name), h('small', {}, `${layer.lineType}, ${weight(layer.lineWeight)}`))),
        h('span', { className: 'count' }, count(layer.count)),
        h('button', { type: 'button', className: 'link', aria: { label: `Show only ${layer.name}` }, onclick: () => setLayers((l) => l === layer) }, 'Only')),
    };
  });
  const setLayers = (on: (layer: Scene['layers'][number]) => boolean) => {
    const states = scene.layers.map(on);
    for (const [i, { layer, box }] of rows.entries()) box.checked = layer.on = states[i]!;
    if (view.chosen && 'layer' in view.chosen && !scene.layers[view.chosen.layer]!.on) choose(null);
    view.redraw();
  };
  const unused = scene.layers.filter((l) => l.empty).length;
  let hideUnused = !!block;
  const filter = h('input', { type: 'search', className: 'input', placeholder: 'Filter layers', aria: { label: 'Filter layers' }, oninput: () => listLayers() });
  const none = h('li', { className: 'muted' }, 'No layer matches.');
  const unusedButton = h('button', { type: 'button', className: 'link', onclick: () => { hideUnused = !hideUnused; listLayers(); } });
  const layersTab = button('', () => openTab(true), 'small-button');
  const listLayers = () => {
    const text = filter.value.trim().toLowerCase();
    let listed = 0;
    let shown = 0;
    for (const { layer, row } of rows) {
      const kept = !(hideUnused && layer.empty);
      row.hidden = !kept || !layer.name.toLowerCase().includes(text);
      if (kept) listed++;
      if (!row.hidden) shown++;
    }
    none.hidden = shown > 0;
    layersTab.textContent = `Layers ${count(listed)}`;
    unusedButton.textContent = hideUnused ? `Show empty layers (${count(unused)})` : 'Hide empty layers';
  };
  const layersPanel = h('div', { className: 'panel' }, filter,
    h('div', { className: 'links' }, h('button', { type: 'button', className: 'link', onclick: () => setLayers(() => true) }, 'Show all'), unused > 0 && unusedButton),
    h('ul', { className: 'list' }, ...rows.map((r) => r.row), none));

  // Blocks
  const blockButtons = new Map<string, HTMLButtonElement>();
  const blocksPanel = h('div', { className: 'panel' },
    h('ul', { className: 'list' },
      ...scene.blocks.map(({ name, count: n }) => {
        const circle = h('button', {
          type: 'button', className: 'block', aria: { pressed: 'false' },
          onclick: () => {
            view.circled = view.circled === name ? null : name;
            for (const [other, b] of blockButtons) b.setAttribute('aria-pressed', String(other === view.circled));
            view.redraw();
          },
        }, h('span', {}, name), h('span', { className: 'count' }, count(n)));
        blockButtons.set(name, circle);
        return h('li', {}, circle, h('button', { type: 'button', className: 'link', aria: { label: `Open block ${name}` }, onclick: () => open(name) }, 'Open'));
      }),
      !scene.blocks.length && h('li', { className: 'muted' }, 'No blocks in here.')));
  const blocksTab = button(`Blocks ${count(scene.blocks.length)}`, () => openTab(false), 'small-button');
  const openTab = (layers: boolean) => {
    layersPanel.hidden = !layers;
    blocksPanel.hidden = layers;
    layersTab.setAttribute('aria-pressed', String(layers));
    blocksTab.setAttribute('aria-pressed', String(!layers));
  };

  // Find
  const words = h('input', { type: 'search', className: 'input', placeholder: flat ? 'Find text or a block' : 'Find, such as P-0010', aria: { label: 'Find a pile, block or text' } });
  const findButton = h('button', { type: 'submit', className: 'button small-button' }, 'Find');
  const result = h('span', { className: 'muted', role: 'status' });
  let hits: Item[] = [];
  let hit = -1;
  const forget = () => {
    hits = [];
    hit = -1;
    result.textContent = '';
    findButton.textContent = 'Find';
  };
  words.addEventListener('input', forget);
  const find = h('form', {
    className: 'find', role: 'search',
    onsubmit: (event: SubmitEvent) => {
      event.preventDefault();
      if (!hits.length) hits = scene.find(words.value);
      if (!hits.length) return void (result.textContent = words.value.trim() ? 'Nothing found' : '');
      hit = (hit + 1) % hits.length;
      const item = hits[hit]!;
      // What was asked for is shown, also when its layer was hidden.
      if (!scene.layers[item.layer]!.on) setLayers((l) => l.on || l === scene.layers[item.layer]);
      choose(item, true);
      result.textContent = `${count(hit + 1)} of ${count(hits.length)}`;
      findButton.textContent = hits.length > 1 ? 'Next' : 'Find';
    },
  }, words, findButton, result);

  // Switches under the drawing
  const check = (label: string, set: (on: boolean) => void) => {
    const box = h('input', { type: 'checkbox', checked: true, onchange: () => { set(box.checked); view.redraw(); } });
    return h('label', { className: 'check' }, box, h('span', {}, label));
  };
  const switches = h('div', { className: 'switches' },
    check('Show line thickness', (on) => (view.thick = on)),
    scene.marks.length > 0 && check(`Mark ${items(scene.marks.length, 'left-out item')}`, (on) => {
      view.marks = on;
      if (!on && view.chosen && 'at' in view.chosen) choose(null);
    }));

  const pointer = h('span', { className: 'place', aria: { hidden: 'true' } });
  const hint = h('span', { className: 'hint', aria: { hidden: 'true' } }, matchMedia('(pointer: coarse)').matches ? 'Tap to move and zoom' : 'Click, then scroll to zoom');
  const simplified = h('p', { className: 'muted', hidden: true }, 'There is too much in view to draw every block, so some are dots. Zoom in to see them.');
  const element = h('div', { className: 'viewer' },
    h('div', { className: 'bar' }, find,
      h('div', { className: 'tools' },
        button('Fit', () => view.fit(), 'small-button'),
        h('button', { type: 'button', className: 'button small-button', aria: { label: 'Zoom in' }, onclick: () => view.zoom(1.6) }, '+'),
        h('button', { type: 'button', className: 'button small-button', aria: { label: 'Zoom out' }, onclick: () => view.zoom(1 / 1.6) }, '−'),
        full())),
    h('div', { className: 'stage' }, canvas, pointer, hint),
    h('div', { className: 'side', role: 'group', aria: { label: 'Layers and blocks' } }, h('div', { className: 'tools' }, layersTab, blocksTab), layersPanel, blocksPanel),
    h('div', { className: 'foot' }, switches, simplified,
      scene.hasLineTypeText && h('p', { className: 'muted' }, 'Lines with text in them, such as a fence with an X, are shown as plain dashes. The file keeps the text.'),
      details));

  view.drawn = (many) => (simplified.hidden = !many);
  view.failed = (error) => {
    console.error(error);
    watch.disconnect();
    failed();
  };
  const watch = new ResizeObserver(() => view.resize());
  watch.observe(canvas);
  steer(canvas, view, choose, (x, y) => {
    const [wx, wy] = view.world(x, y);
    pointer.textContent = `${axes[0]![0]} ${exact.format(wx + ox)}  ${axes[1]![0]} ${exact.format(wy + oy)}`;
  });
  listLayers();
  openTab(true);
  return element;
}

/** Mouse, touch and keyboard. The page keeps scrolling normally until the drawing is clicked or tapped. */
function steer(canvas: HTMLCanvasElement, view: View, choose: (found: Item | Mark | null) => void, at: (x: number, y: number) => void) {
  const fingers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  const spot = (event: MouseEvent) => {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, spot(event));
    if (fingers.size === 1) moved = 0;
    view.aim = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    const now = spot(event);
    if (event.pointerType === 'mouse') at(now.x, now.y);
    const before = fingers.get(event.pointerId);
    if (!before) return;
    fingers.set(event.pointerId, now);
    moved += Math.hypot(now.x - before.x, now.y - before.y);
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
    if (!other) return view.move(now.x - before.x, now.y - before.y);
    const apart = (p: typeof now) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
    view.move((now.x - before.x) / 2, (now.y - before.y) / 2);
    view.zoom(apart(now) / apart(before), (now.x + other.x) / 2, (now.y + other.y) / 2);
  });
  const up = (event: PointerEvent) => {
    const last = fingers.get(event.pointerId);
    fingers.delete(event.pointerId);
    if (event.type !== 'pointerup' || !last || fingers.size || moved >= 5) return;
    canvas.focus({ preventScroll: true });
    choose(view.pick(last.x, last.y));
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (event) => {
    if (document.activeElement !== canvas && !event.ctrlKey && !canvas.closest('dialog')) return;
    event.preventDefault();
    const { x, y } = spot(event);
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 30 : 1;
    view.zoom(Math.exp(-event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.002)), x, y);
  }, { passive: false });
  const keys: Record<string, () => void> = {
    ArrowLeft: () => view.move(60, 0), ArrowRight: () => view.move(-60, 0), ArrowUp: () => view.move(0, 60), ArrowDown: () => view.move(0, -60),
    '+': () => view.zoom(1.5), '=': () => view.zoom(1.5), '-': () => view.zoom(1 / 1.5), '0': () => view.fit(),
    Enter: () => choose(view.pick(view.width / 2, view.height / 2)),
  };
  canvas.addEventListener('keydown', (event) => {
    const act = keys[event.key];
    if (!act || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    view.aim = true;
    act();
  });
  canvas.addEventListener('blur', () => {
    view.aim = false;
    view.redraw();
  });
}

/** Opens a block in a window over the page. Blocks inside it open in the same window, with Back. */
function openBlock(drawing: Drawing, first: string, from: Contents = drawing) {
  const trail = [first];
  const title = h('h2', { id: 'block-title', tabIndex: -1 });
  const text = h('p', { className: 'muted' });
  const back = button('Back', () => {
    trail.pop();
    show();
  });
  const body = h('div', {});
  const find = (name: string) => drawing.blocks!.find((b) => b.name.toLowerCase() === name.toLowerCase())!;
  const show = () => {
    const block = find(trail.at(-1)!);
    const copies = from.entities.filter((e) => e.type === 'insert' && e.block.toLowerCase() === block.name.toLowerCase()).length;
    title.textContent = `Block ${block.name}`;
    text.textContent = trail.length > 1 ? `Inside ${find(trail.at(-2)!).name}` : `Used ${items(copies, 'time')} ${from.paper ? 'on this sheet' : 'in the drawing'}`;
    back.hidden = trail.length < 2;
    const failed = () => body.replaceChildren(h('p', {}, 'This block cannot be shown.'));
    try {
      const shell = h('div', {});
      const full = fullScreen(shell);
      shell.append(createTools(drawing, failed, {
        full: full.button,
        contents: blockContents(block),
        block: { base: block.basePoint, open: (name) => { trail.push(name); show(); } },
      }));
      body.replaceChildren(shell);
    } catch {
      failed();
    }
    title.focus();
  };
  const dialog: HTMLDialogElement = h('dialog', { className: 'window', aria: { labelledby: 'block-title' }, onclose: () => dialog.remove() },
    h('div', { className: 'window-head' }, h('div', {}, title, text), h('div', { className: 'row' }, back, button('Close', () => dialog.close(), 'main-button'))),
    body);
  document.body.append(dialog);
  dialog.showModal();
  show();
}

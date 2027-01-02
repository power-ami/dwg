type Child = Node | string | false | null | undefined;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & {
  aria?: Record<string, string>;
};

/** Makes an element. Text is always set as text, never as HTML, because it can come from a drawing. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props<K>, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  const { aria, ...rest } = props ?? {};
  Object.assign(element, rest);
  for (const [name, value] of Object.entries(aria ?? {})) element.setAttribute(`aria-${name}`, value);
  element.append(...children.filter((c): c is Node | string => !!c));
  return element;
}

export const button = (text: string, onclick: (event: MouseEvent) => void, look = '') =>
  h('button', { type: 'button', className: `button ${look}`, onclick }, text);

export const card = (title: string, tag: string | null, ...children: Child[]) =>
  h('section', { className: 'card' }, h('h2', { className: 'title', tabIndex: -1 }, title, tag && h('span', { className: 'tag' }, tag)), ...children);

export const rows = (label: string, values: [string, string][]) =>
  h('table', { className: 'rows', aria: { label } }, h('tbody', {}, ...values.map(([name, value]) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, value)))));

export function note(title: string | null, text: string | string[], error = false) {
  const body = typeof text === 'string' ? h('p', {}, text) : h('ul', {}, ...text.map((t) => h('li', {}, t)));
  return h('div', { className: error ? 'note error' : 'note' }, title && h('strong', {}, title), body);
}

/** Saves a file from memory. */
export function save(name: string, parts: BlobPart[], type: string) {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Copies text, and says so on the button for a moment. */
export async function copy(event: MouseEvent, text: string) {
  const target = event.currentTarget as HTMLButtonElement;
  const label = target.textContent;
  try {
    await navigator.clipboard.writeText(text);
    target.textContent = 'Copied';
  } catch {
    target.textContent = 'Could not copy';
  }
  setTimeout(() => (target.textContent = label), 2000);
}

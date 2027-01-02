import type { Drawing } from './types';

/** The JSON file of a drawing, with each item on its own line so that it can be read and compared. */
export function toFile(drawing: Drawing): string {
  const fields = Object.entries(drawing).filter(([, value]) => value !== undefined);
  const lines = fields.map(([name, value]) => {
    const text =
      Array.isArray(value) && value.length ? `[\n${value.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]` : JSON.stringify(value);
    return `  ${JSON.stringify(name)}: ${text}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

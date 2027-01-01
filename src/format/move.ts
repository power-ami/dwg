import type { Entity, Point3, Viewport } from './types';

/** An item of a sheet, moved. What a viewport shows stays the same. */
export function moveItem<T extends Entity | Viewport>(item: T, dx: number, dy: number): T {
  if (!dx && !dy) return item;
  const move = ([x, y, z]: Point3): Point3 => [x + dx, y + dy, z];
  const e: Entity | Viewport = item;
  const moved = (): Entity | Viewport => {
    switch (e.type) {
      case 'line': return { ...e, start: move(e.start), end: move(e.end) };
      case 'polyline': return { ...e, points: e.points.map(([x, y, ...bulge]) => [x + dx, y + dy, ...bulge]) };
      case 'circle': case 'arc': case 'viewport': return { ...e, center: move(e.center) };
      case 'insert':
        return { ...e, position: move(e.position), ...(e.attributes && { attributes: e.attributes.map((a) => ({ ...a, position: move(a.position) })) }) };
      default: return { ...e, position: move(e.position) };
    }
  };
  return moved() as T;
}

import type { Entity, Point3 } from '../format/types';
import type { Full, Prepared } from './prepare';

/** A box around items. Text and bulges are only roughly measured: this sets the first view. */
export interface Box { min: Point3; max: Point3 }

const grow = (box: Box | undefined, x: number, y: number, z: number, by = 0): Box =>
  box
    ? {
        min: [Math.min(box.min[0], x - by), Math.min(box.min[1], y - by), Math.min(box.min[2], z)],
        max: [Math.max(box.max[0], x + by), Math.max(box.max[1], y + by), Math.max(box.max[2], z)],
      }
    : { min: [x - by, y - by, z], max: [x + by, y + by, z] };

export function extents(drawing: Prepared): Box | undefined {
  const byName = new Map(drawing.blocks.map((b) => [b.name, b]));
  const known = new Map<string, Box | undefined>();
  const blockBox = (name: string): Box | undefined => {
    if (!known.has(name)) {
      known.set(name, undefined);
      known.set(name, around(byName.get(name)?.entities ?? []));
    }
    return known.get(name);
  };
  const around = (entities: Full<Entity>[]) => {
    let box: Box | undefined;
    for (const e of entities) {
      switch (e.type) {
        case 'line': box = grow(grow(box, ...e.start), ...e.end); break;
        case 'polyline': for (const [x, y] of e.points) box = grow(box, x, y, e.elevation, e.width / 2); break;
        case 'circle': case 'arc': box = grow(box, ...e.center, e.radius); break;
        case 'text': case 'mtext': box = grow(box, ...e.position, e.height); break;
        case 'point': box = grow(box, ...e.position); break;
        case 'insert': {
          box = grow(box, ...e.position);
          const inner = blockBox(e.block);
          if (!inner) break;
          const base = byName.get(e.block)!.basePoint;
          const turn = (e.rotation * Math.PI) / 180;
          for (const x of [inner.min[0], inner.max[0]])
            for (const y of [inner.min[1], inner.max[1]]) {
              const dx = (x - base[0]) * e.scale[0];
              const dy = (y - base[1]) * e.scale[1];
              box = grow(box, e.position[0] + dx * Math.cos(turn) - dy * Math.sin(turn), e.position[1] + dx * Math.sin(turn) + dy * Math.cos(turn), e.position[2]);
            }
        }
      }
    }
    return box;
  };
  return around(drawing.entities);
}

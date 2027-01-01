import { newId } from './ids';
import type { Layout, SceneObject } from './types';

export const OBJECT_PRESETS = [
  { id: 'station', kind: 'building' as const, name: 'Station' },
  { id: 'shed', kind: 'building' as const, name: 'Engine shed' },
  { id: 'stop', kind: 'destination' as const, name: 'Stop' },
];

export function placeObject(
  layout: Layout,
  presetId: string,
  x: number,
  y: number,
): Layout {
  const preset = OBJECT_PRESETS.find((item) => item.id === presetId);
  if (!preset) throw new Error(`Unknown object ${presetId}`);
  if (!insideTable(layout, x, y)) {
    throw new Error('Object is outside the table');
  }
  const object: SceneObject = {
    id: newId('obj'),
    kind: preset.kind,
    name: preset.name,
    x,
    y,
    z: 0,
    rotation: 0,
  };
  return {
    ...layout,
    revision: layout.revision + 1,
    objects: [...layout.objects, object],
  };
}

export function insideTable(layout: Layout, x: number, y: number): boolean {
  return (
    Math.abs(x) <= layout.table.widthMm / 2 && Math.abs(y) <= layout.table.depthMm / 2
  );
}

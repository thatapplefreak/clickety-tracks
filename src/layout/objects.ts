import { newId } from './ids';
import type { Layout, SceneObject } from './types';

export type ObjectModel =
  | 'station'
  | 'shed'
  | 'stop'
  | 'tree'
  | 'pine'
  | 'hill'
  | 'water_tower'
  | 'water_tower_yellow'
  | 'signal_house'
  | 'crane'
  | 'grain_mill'
  | 'sawmill'
  | 'barn'
  | 'barrel_loader'
  | 'airfield'
  | 'sign_stop'
  | 'sign_crossing'
  | 'sign_light';

export interface ObjectPreset {
  id: ObjectModel;
  kind: SceneObject['kind'];
  name: string;
  /** Ground the object covers at rotation 0, millimetres. */
  widthMm: number;
  depthMm: number;
  /** Flat colour for views that draw only the footprint. */
  color: number;
}

export const OBJECT_PRESETS: readonly ObjectPreset[] = [
  {
    id: 'station',
    kind: 'building',
    name: 'Station',
    widthMm: 96,
    depthMm: 56,
    color: 0xb5503c,
  },
  {
    id: 'shed',
    kind: 'building',
    name: 'Engine shed',
    widthMm: 96,
    depthMm: 70,
    color: 0x8b5a3c,
  },
  {
    id: 'stop',
    kind: 'destination',
    name: 'Stop',
    widthMm: 44,
    depthMm: 26,
    color: 0x3d6ea8,
  },
  {
    id: 'tree',
    kind: 'scenery',
    name: 'Tree',
    widthMm: 46,
    depthMm: 46,
    color: 0x5f9a4a,
  },
  {
    id: 'pine',
    kind: 'scenery',
    name: 'Pine tree',
    widthMm: 40,
    depthMm: 40,
    color: 0x2f6f4b,
  },
  {
    id: 'hill',
    kind: 'scenery',
    name: 'Hill',
    widthMm: 170,
    depthMm: 120,
    color: 0x86b05a,
  },
  {
    id: 'water_tower',
    kind: 'building',
    name: 'Water tower',
    widthMm: 72,
    depthMm: 64,
    color: 0xc8302c,
  },
  {
    id: 'water_tower_yellow',
    kind: 'building',
    name: 'Yellow water tower',
    widthMm: 72,
    depthMm: 64,
    color: 0xf3bd2b,
  },
  {
    id: 'signal_house',
    kind: 'building',
    name: 'Signal house',
    widthMm: 60,
    depthMm: 48,
    color: 0x3c4247,
  },
  {
    id: 'crane',
    kind: 'building',
    name: 'Cargo crane',
    widthMm: 60,
    depthMm: 124,
    color: 0x7d858e,
  },
  {
    id: 'grain_mill',
    kind: 'building',
    name: 'Grain mill',
    widthMm: 74,
    depthMm: 116,
    color: 0x17704c,
  },
  {
    id: 'sawmill',
    kind: 'building',
    name: 'Sawmill',
    widthMm: 152,
    depthMm: 114,
    color: 0x6d747b,
  },
  {
    id: 'barn',
    kind: 'building',
    name: 'Barn',
    widthMm: 132,
    depthMm: 104,
    color: 0xb3242c,
  },
  {
    id: 'barrel_loader',
    kind: 'building',
    name: 'Barrel loader',
    widthMm: 106,
    depthMm: 88,
    color: 0x1f7a4d,
  },
  {
    id: 'airfield',
    kind: 'building',
    name: 'Airfield tower',
    widthMm: 136,
    depthMm: 96,
    color: 0x7fae4c,
  },
  {
    id: 'sign_stop',
    kind: 'scenery',
    name: 'Stop sign',
    widthMm: 26,
    depthMm: 14,
    color: 0xcf2130,
  },
  {
    id: 'sign_crossing',
    kind: 'scenery',
    name: 'Crossing sign',
    widthMm: 26,
    depthMm: 14,
    color: 0xf3bd2b,
  },
  {
    id: 'sign_light',
    kind: 'scenery',
    name: 'Traffic light sign',
    widthMm: 28,
    depthMm: 20,
    color: 0xe0a81c,
  },
];

const MODEL_FOR_KIND: Record<SceneObject['kind'], ObjectModel> = {
  building: 'station',
  destination: 'stop',
  scenery: 'tree',
};

/**
 * Preset that an object on the table was made from. Saves keep only the kind and the
 * name, so an object with an unknown name gets the usual preset for its kind.
 */
export function presetOf(object: Pick<SceneObject, 'kind' | 'name'>): ObjectPreset {
  const exact = OBJECT_PRESETS.find(
    (item) => item.kind === object.kind && item.name === object.name,
  );
  const usual = MODEL_FOR_KIND[object.kind];
  return exact ?? OBJECT_PRESETS.find((item) => item.id === usual)!;
}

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

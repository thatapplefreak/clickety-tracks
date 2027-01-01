// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { SceneObject } from './types';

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
  /** How the object holds on to track. Missing means it only stands on the table. */
  attachMode?: 'trackside-magnet';
  /**
   * Now a track piece (`dest_…` in the catalog), so the palette leaves it out. Saved and
   * ready-made layouts still hold it as an object.
   */
  retired?: boolean;
}

export const OBJECT_PRESETS: readonly ObjectPreset[] = [
  {
    id: 'station',
    kind: 'building',
    name: 'Station',
    widthMm: 120,
    depthMm: 64,
    color: 0xb5503c,
  },
  {
    id: 'shed',
    kind: 'building',
    name: 'Engine shed',
    widthMm: 112,
    depthMm: 74,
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
    widthMm: 36,
    depthMm: 24,
    color: 0x5f9a4a,
  },
  {
    id: 'pine',
    kind: 'scenery',
    name: 'Pine tree',
    widthMm: 40,
    depthMm: 24,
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
    retired: true,
  },
  {
    id: 'water_tower_yellow',
    kind: 'building',
    name: 'Yellow water tower',
    widthMm: 80,
    depthMm: 68,
    color: 0xf3bd2b,
    attachMode: 'trackside-magnet',
  },
  {
    id: 'signal_house',
    kind: 'building',
    name: 'Signal house',
    widthMm: 60,
    depthMm: 48,
    color: 0x3c4247,
    retired: true,
  },
  {
    id: 'crane',
    kind: 'building',
    name: 'Cargo crane',
    widthMm: 60,
    depthMm: 124,
    color: 0x7d858e,
    retired: true,
  },
  {
    id: 'grain_mill',
    kind: 'building',
    name: 'Grain mill',
    widthMm: 74,
    depthMm: 116,
    color: 0x17704c,
    retired: true,
  },
  {
    id: 'sawmill',
    kind: 'building',
    name: 'Sawmill',
    widthMm: 152,
    depthMm: 114,
    color: 0x6d747b,
    retired: true,
  },
  {
    id: 'barn',
    kind: 'building',
    name: 'Barn',
    widthMm: 180,
    depthMm: 130,
    color: 0xb3242c,
  },
  {
    id: 'barrel_loader',
    kind: 'building',
    name: 'Barrel loader',
    widthMm: 148,
    depthMm: 88,
    color: 0x1f7a4d,
  },
  {
    id: 'airfield',
    kind: 'building',
    name: 'Airfield tower',
    widthMm: 200,
    depthMm: 200,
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

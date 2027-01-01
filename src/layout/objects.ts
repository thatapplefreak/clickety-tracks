// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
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
    throw new Error('Object is outside the table.');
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

/** Object to place: preset id, then the middle of it in millimetres. */
export type SceneryRow = [preset: ObjectModel, x: number, y: number];

export function addScenery(layout: Layout, rows: SceneryRow[]): Layout {
  const { revision } = layout;
  const placed = rows.reduce(
    (current, [preset, x, y]) => placeObject(current, preset, x, y),
    layout,
  );
  return { ...placed, revision };
}

export function insideTable(layout: Layout, x: number, y: number): boolean {
  return (
    Math.abs(x) <= layout.table.widthMm / 2 && Math.abs(y) <= layout.table.depthMm / 2
  );
}

/** Gap left between an object and its copy, millimetres. */
const COPY_GAP_MM = 10;

function withObjects(layout: Layout, objects: SceneObject[]): Layout {
  return { ...layout, revision: layout.revision + 1, objects };
}

function objectById(layout: Layout, objectId: string): SceneObject {
  const object = layout.objects.find((item) => item.id === objectId);
  if (!object) throw new Error('Object not found.');
  return object;
}

function replaceObject(layout: Layout, next: SceneObject): Layout {
  return withObjects(
    layout,
    layout.objects.map((item) => (item.id === next.id ? next : item)),
  );
}

/** Move an object. Its middle has to stay on the table. */
export function moveObject(
  layout: Layout,
  objectId: string,
  x: number,
  y: number,
): Layout {
  const object = objectById(layout, objectId);
  if (!insideTable(layout, x, y)) throw new Error('Object is outside the table.');
  return replaceObject(layout, { ...object, x, y });
}

/** Set the angle of an object in radians, counter-clockwise from its first position. */
export function setObjectRotation(
  layout: Layout,
  objectId: string,
  rotation: number,
): Layout {
  const turn = Math.PI * 2;
  return replaceObject(layout, {
    ...objectById(layout, objectId),
    rotation: ((rotation % turn) + turn) % turn,
  });
}

export function removeObject(layout: Layout, objectId: string): Layout {
  objectById(layout, objectId);
  return withObjects(
    layout,
    layout.objects.filter((item) => item.id !== objectId),
  );
}

/**
 * Copy an object to the first free spot beside it. With no free spot, the copy only has
 * to be on the table. The copy is the last object of the returned layout.
 */
export function duplicateObject(layout: Layout, objectId: string): Layout {
  const source = objectById(layout, objectId);
  const { widthMm, depthMm } = presetOf(source);
  const along = widthMm + COPY_GAP_MM;
  const across = depthMm + COPY_GAP_MM;
  const cos = Math.cos(source.rotation);
  const sin = Math.sin(source.rotation);
  const spots = [
    [along, 0],
    [-along, 0],
    [0, -across],
    [0, across],
  ].map(([dx, dy]) => ({
    ...source,
    x: source.x + dx! * cos - dy! * sin,
    y: source.y + dx! * sin + dy! * cos,
  }));
  const copy =
    spots.find(
      (spot) =>
        footprint(spot).every((corner) => insideTable(layout, corner.x, corner.y)) &&
        !coversTrack(layout, spot) &&
        !layout.objects.some((other) => objectsOverlap(spot, other)),
    ) ??
    spots.find((spot) => insideTable(layout, spot.x, spot.y)) ??
    source;
  return withObjects(layout, [...layout.objects, { ...copy, id: newId('obj') }]);
}

/** Nearest point of the table, so a dragged object cannot leave it. */
export function clampToTable(
  layout: Layout,
  x: number,
  y: number,
): { x: number; y: number } {
  const halfWidth = layout.table.widthMm / 2;
  const halfDepth = layout.table.depthMm / 2;
  return {
    x: Math.min(halfWidth, Math.max(-halfWidth, x)),
    y: Math.min(halfDepth, Math.max(-halfDepth, y)),
  };
}

/** Corners of the ground an object covers. */
export function footprint(object: SceneObject): { x: number; y: number }[] {
  const { widthMm, depthMm } = presetOf(object);
  const cos = Math.cos(object.rotation);
  const sin = Math.sin(object.rotation);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => {
    const dx = (sx! * widthMm) / 2;
    const dy = (sy! * depthMm) / 2;
    return { x: object.x + dx * cos - dy * sin, y: object.y + dx * sin + dy * cos };
  });
}

/** Distance from a point to the ground an object covers. 0 when it is on it. */
function distanceToObject(object: SceneObject, x: number, y: number): number {
  const { widthMm, depthMm } = presetOf(object);
  const cos = Math.cos(object.rotation);
  const sin = Math.sin(object.rotation);
  const dx = x - object.x;
  const dy = y - object.y;
  return Math.hypot(
    Math.max(0, Math.abs(dx * cos + dy * sin) - widthMm / 2),
    Math.max(0, Math.abs(dy * cos - dx * sin) - depthMm / 2),
  );
}

/** Whether two objects stand on some of the same ground. */
export function objectsOverlap(a: SceneObject, b: SceneObject): boolean {
  const corners = [footprint(a), footprint(b)];
  // Two rectangles are apart when they are apart along a side of either one.
  return [a.rotation, b.rotation]
    .flatMap((angle) => [angle, angle + Math.PI / 2])
    .every((angle) => {
      const [first, second] = corners.map((points) => {
        const along = points.map(
          (point) => point.x * Math.cos(angle) + point.y * Math.sin(angle),
        );
        return { min: Math.min(...along), max: Math.max(...along) };
      });
      return first!.min < second!.max && second!.min < first!.max;
    });
}

/** Whether an object stands within `marginMm` of any track, at any height. */
export function coversTrack(layout: Layout, object: SceneObject, marginMm = 0): boolean {
  const reach = TRACK_WIDTH_MM / 2 + marginMm;
  return layout.pieces.some((piece) =>
    geometryOf(piece).routes.some((route) =>
      sampleCenterline(transformSegments(piece, route.segments), 8).some(
        (point) => distanceToObject(object, point.x, point.y) < reach,
      ),
    ),
  );
}

/** Objects from back to front as seen from above: a small one is on top of a large one. */
export function objectsBackToFront(layout: Layout): SceneObject[] {
  const area = (object: SceneObject): number => {
    const { widthMm, depthMm } = presetOf(object);
    return widthMm * depthMm;
  };
  return [...layout.objects].sort((a, b) => area(b) - area(a));
}

/** The front object over a point of the table, as seen from above. */
export function objectAt(layout: Layout, x: number, y: number): SceneObject | null {
  return (
    objectsBackToFront(layout)
      .reverse()
      .find((object) => distanceToObject(object, x, y) === 0) ?? null
  );
}

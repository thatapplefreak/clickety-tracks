// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { buildingGrounds, geometryOf } from '../catalog/geometry';
import { elevationAt } from '../geometry/elevatedRoute';
import { routeLength, sampleCenterline, sampleRoute } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import type { Vec2 } from '../geometry/vec';
import { newId } from './ids';
import type { Layout, PlacedPiece, SceneObject, TrackAttachment } from './types';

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

/** An object this near the middle of a track snaps to its side. */
export const MAGNET_SNAP_MM = 70;
/** An attached object comes off once it is pulled this far from its track. */
export const MAGNET_UNSNAP_MM = 85;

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

/** Where an attached object stands. */
type AttachedPose = Pick<SceneObject, 'x' | 'y' | 'z' | 'rotation'>;

export interface TrackSnap extends AttachedPose {
  attachedTo: TrackAttachment;
}

/** Angle from 0 up to a full turn. */
function wholeTurn(angle: number): number {
  const turn = Math.PI * 2;
  return ((angle % turn) + turn) % turn;
}

/**
 * Place against the side of a piece of track, with the object's front edge (local -Y)
 * touching the wood. Null when the piece has no route to follow.
 */
function attachedPose(
  piece: PlacedPiece,
  { side, alongMm }: TrackAttachment,
  depthMm: number,
): AttachedPose | null {
  const route = geometryOf(piece).routes[0];
  if (!route) return null;
  const segments = transformSegments(piece, route.segments);
  const length = routeLength(segments);
  if (length === 0) return null;
  const along = Math.min(length, Math.max(0, alongMm ?? length / 2));
  const { position, heading } = sampleRoute(segments, along);
  const worldSide = piece.flipped ? -side : side;
  const offset = worldSide * (TRACK_WIDTH_MM / 2 + depthMm / 2);
  return {
    x: position.x - Math.sin(heading) * offset,
    y: position.y + Math.cos(heading) * offset,
    z: Math.max(0, elevationAt(piece, along / length, 0, route)),
    rotation: wholeTurn(worldSide === 1 ? heading : heading + Math.PI),
  };
}

const SNAP_STEP_MM = 4;

/** Nearest spot on the middle of a piece's first route. */
function nearestOnRoute(
  piece: PlacedPiece,
  x: number,
  y: number,
): { distMm: number; attachedTo: TrackAttachment } | null {
  const route = geometryOf(piece).routes[0];
  if (!route) return null;
  const segments = transformSegments(piece, route.segments);
  const length = routeLength(segments);
  if (length === 0) return null;
  const at = (alongMm: number) => {
    const { position, heading } = sampleRoute(segments, alongMm);
    const dx = x - position.x;
    const dy = y - position.y;
    return {
      alongMm,
      distMm: Math.hypot(dx, dy),
      ahead: dx * Math.cos(heading) + dy * Math.sin(heading),
      left: dy * Math.cos(heading) - dx * Math.sin(heading),
    };
  };
  const steps = Math.ceil(length / SNAP_STEP_MM);
  let best = at(0);
  for (let i = 1; i <= steps; i += 1) {
    const next = at((length * i) / steps);
    if (next.distMm < best.distMm) best = next;
  }
  // Slide from the nearest sample to the spot beside the point, so a drag is smooth.
  const ahead = Math.min(SNAP_STEP_MM, Math.max(-SNAP_STEP_MM, best.ahead));
  const slid = at(Math.min(length, Math.max(0, best.alongMm + ahead)));
  if (slid.distMm < best.distMm) best = slid;
  const worldSide = best.left >= 0 ? 1 : -1;
  const side = piece.flipped ? (-worldSide as 1 | -1) : worldSide;
  return {
    distMm: best.distMm,
    attachedTo: { pieceId: piece.id, side, alongMm: best.alongMm },
  };
}

/**
 * Place beside the nearest track for an object that holds on to it, on the side nearer
 * the point. Null when no track has its middle within `maxDistMm`, or when the object
 * would leave the table there or stand in the building of any piece.
 */
export function findTrackSnapForObject(
  layout: Layout,
  preset: ObjectPreset,
  x: number,
  y: number,
  maxDistMm = MAGNET_SNAP_MM,
): TrackSnap | null {
  let best: { distMm: number; snap: TrackSnap } | null = null;
  for (const piece of layout.pieces) {
    const near = nearestOnRoute(piece, x, y);
    if (!near || near.distMm > maxDistMm) continue;
    if (best && near.distMm >= best.distMm) continue;
    const pose = attachedPose(piece, near.attachedTo, preset.depthMm);
    if (!pose || !insideTable(layout, pose.x, pose.y)) continue;
    if (onBuilding(layout, groundAt(pose, preset))) continue;
    best = { distMm: near.distMm, snap: { ...pose, attachedTo: near.attachedTo } };
  }
  return best?.snap ?? null;
}

/** The object standing free on the table. */
function detached(layout: Layout, object: SceneObject): SceneObject {
  const { attachedTo, ...free } = object;
  if (!attachedTo) return object;
  // Track can hold an object over the table edge, where it could not stand by itself.
  return { ...free, ...clampToTable(layout, object.x, object.y), z: 0 };
}

/**
 * Put an object at a point, where one with magnets takes hold of track nearby. It lets
 * go of the track it is on only when it is pulled clear of it.
 */
function settled(layout: Layout, object: SceneObject, x: number, y: number): SceneObject {
  const moved = { ...object, x, y };
  const preset = presetOf(object);
  if (preset.attachMode !== 'trackside-magnet') return moved;
  const hostId = object.attachedTo?.pieceId;
  const host = layout.pieces.filter((piece) => piece.id === hostId);
  const snap =
    findTrackSnapForObject(layout, preset, x, y) ??
    findTrackSnapForObject({ ...layout, pieces: host }, preset, x, y, MAGNET_UNSNAP_MM);
  return snap ? { ...moved, ...snap } : detached(layout, moved);
}

/** Layout with some objects changed. The same layout when none are. */
function mapObjects(
  layout: Layout,
  change: (object: SceneObject) => SceneObject,
): Layout {
  const objects = layout.objects.map(change);
  const same = objects.every((object, index) => object === layout.objects[index]);
  return same ? layout : { ...layout, objects };
}

function followed(layout: Layout, object: SceneObject, host: PlacedPiece): SceneObject {
  const pose = attachedPose(host, object.attachedTo!, presetOf(object).depthMm);
  return pose ? { ...object, ...pose } : detached(layout, object);
}

/**
 * Move every object attached to a piece to where the piece now is. This is part of the
 * edit that moved the piece, so the revision stays as it is.
 */
export function syncAttachedObjects(layout: Layout, pieceId: string): Layout {
  const host = layout.pieces.find((piece) => piece.id === pieceId);
  if (!host) return layout;
  return mapObjects(layout, (object) =>
    object.attachedTo?.pieceId === pieceId ? followed(layout, object, host) : object,
  );
}

/** Stand every object attached to a piece on the table, for when the piece goes. */
export function detachObjectsForPiece(layout: Layout, pieceId: string): Layout {
  return mapObjects(layout, (object) =>
    object.attachedTo?.pieceId === pieceId ? detached(layout, object) : object,
  );
}

/** Detach the objects whose track is not in the layout. */
export function detachOrphans(layout: Layout): Layout {
  const ids = new Set(layout.pieces.map((piece) => piece.id));
  return mapObjects(layout, (object) =>
    object.attachedTo && !ids.has(object.attachedTo.pieceId)
      ? detached(layout, object)
      : object,
  );
}

/**
 * Bring attached objects in line after any change to the track. Joining ends can shift
 * pieces other than the one that was edited.
 */
export function syncAllAttachedObjects(layout: Layout): Layout {
  const hosts = new Set(layout.objects.flatMap((item) => item.attachedTo?.pieceId ?? []));
  return [...hosts].reduce(syncAttachedObjects, detachOrphans(layout));
}

/** Place an object. One with magnets attaches to track near the point. */
export function placeObject(
  layout: Layout,
  presetId: string,
  x: number,
  y: number,
): Layout {
  const placed = placeObjectFree(layout, presetId, x, y);
  const objects = placed.objects.map((object, index) =>
    index === layout.objects.length ? settled(layout, object, x, y) : object,
  );
  return { ...placed, objects };
}

/** Place an object exactly at a point, attached to nothing. */
function placeObjectFree(layout: Layout, presetId: string, x: number, y: number): Layout {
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

/** Place the scenery of a ready-made layout, each object exactly where its row says. */
export function addScenery(layout: Layout, rows: SceneryRow[]): Layout {
  const { revision } = layout;
  const placed = rows.reduce(
    (current, [preset, x, y]) => placeObjectFree(current, preset, x, y),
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

/**
 * Move an object. Its middle has to stay on the table. One with magnets attaches to
 * track near the point, and detaches when it is moved clear of its track.
 */
export function moveObject(
  layout: Layout,
  objectId: string,
  x: number,
  y: number,
): Layout {
  const object = objectById(layout, objectId);
  if (!insideTable(layout, x, y)) throw new Error('Object is outside the table.');
  return replaceObject(layout, settled(layout, object, x, y));
}

/** Turns smaller than this leave an object attached, radians. */
const SAME_ANGLE_RAD = 1e-6;

/**
 * Set the angle of an object in radians, counter-clockwise from its first position.
 * Turning an attached object pulls it off its track.
 */
export function setObjectRotation(
  layout: Layout,
  objectId: string,
  rotation: number,
): Layout {
  const object = objectById(layout, objectId);
  const turned = Math.abs(Math.sin((rotation - object.rotation) / 2)) > SAME_ANGLE_RAD;
  return replaceObject(layout, {
    ...(turned ? detached(layout, object) : object),
    rotation: wholeTurn(rotation),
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
 * to be on the table. The copy is the last object of the returned layout. A copy of an
 * object with magnets attaches to track beside it, as if it was placed there.
 */
export function duplicateObject(layout: Layout, objectId: string): Layout {
  const source = detached(layout, objectById(layout, objectId));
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
    spots
      .filter((spot) => insideTable(layout, spot.x, spot.y))
      .map((spot) => settled(layout, spot, spot.x, spot.y))
      .find(
        (spot) =>
          footprint(spot).every((corner) => insideTable(layout, corner.x, corner.y)) &&
          !coversTrack(layout, spot) &&
          !coversBuilding(layout, spot) &&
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

/** A rectangle on the table. */
interface Ground {
  corners: Vec2[];
  angle: number;
}

/** Ground of an object of this size. */
function groundAt(
  { x, y, rotation }: Pick<SceneObject, 'x' | 'y' | 'rotation'>,
  { widthMm, depthMm }: Pick<ObjectPreset, 'widthMm' | 'depthMm'>,
): Ground {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => {
    const dx = (sx! * widthMm) / 2;
    const dy = (sy! * depthMm) / 2;
    return { x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos };
  });
  return { corners, angle: rotation };
}

/** Corners of the ground an object covers. */
export function footprint(object: SceneObject): Vec2[] {
  return groundAt(object, presetOf(object)).corners;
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

/** Overlap too small to count, millimetres. */
const TOUCHING_MM = 0.01;

/** Whether two rectangles overlap by more than `slackMm`. */
function groundsOverlap(a: Ground, b: Ground, slackMm = 0): boolean {
  // Two rectangles are apart when they are apart along a side of either one.
  return [a.angle, b.angle]
    .flatMap((angle) => [angle, angle + Math.PI / 2])
    .every((angle) => {
      const [first, second] = [a, b].map(({ corners }) => {
        const along = corners.map(
          (point) => point.x * Math.cos(angle) + point.y * Math.sin(angle),
        );
        return { min: Math.min(...along), max: Math.max(...along) };
      });
      return first!.min < second!.max - slackMm && second!.min < first!.max - slackMm;
    });
}

/** Whether two objects stand on some of the same ground. */
export function objectsOverlap(a: SceneObject, b: SceneObject): boolean {
  return groundsOverlap(groundAt(a, presetOf(a)), groundAt(b, presetOf(b)));
}

/** Whether this ground is under the building of any piece. Only touching it is fine. */
function onBuilding(layout: Layout, ground: Ground): boolean {
  return layout.pieces.some((piece) =>
    buildingGrounds(piece).some((corners) =>
      groundsOverlap(ground, { corners, angle: piece.rotation }, TOUCHING_MM),
    ),
  );
}

/** Whether an object stands on ground that the building of any piece covers. */
export function coversBuilding(layout: Layout, object: SceneObject): boolean {
  return onBuilding(layout, groundAt(object, presetOf(object)));
}

/** Whether an object stands within `marginMm` of any track, at any height. */
export function coversTrack(layout: Layout, object: SceneObject, marginMm = 0): boolean {
  // An object against the side of the track is beside it, not on it.
  const reach = TRACK_WIDTH_MM / 2 + marginMm - TOUCHING_MM;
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

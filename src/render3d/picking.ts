// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { TRACK_HEIGHT_MM, TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments, worldConnectors } from '../geometry/pose';
import { connectorKey, occupiedConnectors } from '../layout/connections';
import type { Layout, PlacedPiece } from '../layout/types';
import { layoutToThree, threeToLayout } from './coords';
import { profileHeight } from '../geometry/profile';
import { routeProfile } from '../layout/elevation';

const UP = new THREE.Vector3(0, 1, 0);
/** Highest deck the table-plane fallback may pick, millimetres. */
const LOW_DECK_MM = 12;
/** Slack when comparing ray distances to the same surface, millimetres. */
const SAME_DEPTH_MM = 0.5;
/** User data that marks what a mesh belongs to. */
const ITEM_KEYS = ['pieceId', 'objectId'] as const;

export interface LayoutHit {
  x: number;
  y: number;
}

export interface PieceHit extends LayoutHit {
  id: string;
  /** Height of the hit point above the table, millimetres. */
  z: number;
}

export function pointerNdc(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): THREE.Vector2 {
  const rect = canvas.getBoundingClientRect();
  return new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -(((clientY - rect.top) / rect.height) * 2 - 1),
  );
}

/** Layout point where the pointer ray meets the horizontal plane at `heightMm`. */
export function hitPlane(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  heightMm: number,
): LayoutHit | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const point = new THREE.Vector3();
  const plane = new THREE.Plane(UP, -heightMm);
  if (!raycaster.ray.intersectPlane(plane, point)) return null;
  const layout = threeToLayout(point.x, point.y, point.z);
  return { x: layout.x, y: layout.y };
}

export function hitTable(camera: THREE.Camera, ndc: THREE.Vector2): LayoutHit | null {
  return hitPlane(camera, ndc, 0);
}

/** Nearest track piece under the pointer, with the point the ray struck. */
export function hitPiece(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  root: THREE.Object3D,
): PieceHit | null {
  return firstHit(camera, ndc, root, ['pieceId'])?.hit ?? null;
}

/** Nearest track piece or table object under the pointer. */
export function hitItem(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  root: THREE.Object3D,
): PieceHit | null {
  return firstHit(camera, ndc, root, ITEM_KEYS)?.hit ?? null;
}

/** Nearest mesh marked with one of `keys` in its user data, which holds its id. */
function firstHit(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  root: THREE.Object3D,
  keys: readonly string[],
): { hit: PieceHit; distance: number } | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  for (const { object, point, distance } of raycaster.intersectObjects(
    root.children,
    true,
  )) {
    const id = keys.map((key) => ancestorData(object, key)).find(Boolean);
    if (typeof id === 'string') {
      return { hit: { id, ...threeToLayout(point.x, point.y, point.z) }, distance };
    }
  }
  return null;
}

/** Where a new piece goes, and the height of the joint it is meant for, if any. */
export interface PlacementPoint extends LayoutHit {
  z?: number;
}

/** Whether a new piece at this point would join a connector at height `z`. */
export type SnapTest = (x: number, y: number, z: number) => boolean;

/** Distinct heights of the connectors that are still free, millimetres. */
export function openConnectorHeights(layout: Layout): number[] {
  const occupied = occupiedConnectors(layout.connections);
  const heights = new Set<number>();
  for (const piece of layout.pieces) {
    for (const end of worldConnectors(piece, geometryOf(piece))) {
      if (occupied.has(connectorKey(end.pieceId, end.connectorId))) continue;
      heights.add(Math.round(end.z * 100) / 100);
    }
  }
  return [...heights];
}

/**
 * Where a new piece goes. Past the end of a track the ray reaches the table far from
 * where the piece would be drawn, so the deck plane of each height in `heights` is
 * tried first, and the one nearest the camera where the piece snaps wins. Otherwise
 * it is the track point under the pointer, or else the table.
 */
export function placementPoint(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  trackRoot: THREE.Object3D,
  heights: number[] = [],
  snapsAt: SnapTest = () => false,
): PlacementPoint | null {
  const track = firstHit(camera, ndc, trackRoot, ['pieceId']);
  const eye = camera.getWorldPosition(new THREE.Vector3());
  let best: (PlacementPoint & { distance: number }) | null = null;
  for (const z of heights) {
    const deck = z + TRACK_HEIGHT_MM;
    const point = hitPlane(camera, ndc, deck);
    if (!point) continue;
    const at = layoutToThree(point.x, point.y, deck);
    const distance = eye.distanceTo(new THREE.Vector3(at.x, at.y, at.z));
    // Track in front hides this plane from the pointer.
    if (track && distance > track.distance + SAME_DEPTH_MM) continue;
    if (best && distance >= best.distance) continue;
    if (snapsAt(point.x, point.y, z)) best = { ...point, z, distance };
  }
  if (best) return { x: best.x, y: best.y, z: best.z! };
  return track ? { x: track.hit.x, y: track.hit.y } : hitTable(camera, ndc);
}

/**
 * Simulation position of the wrecked vehicle under the pointer, unless track or an object
 * in `itemRoot` is in front of it. A toppled body is drawn beside its track, so the point the ray struck
 * can be far from that position.
 */
export function hitWreckedVehicle(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  trainRoot: THREE.Object3D,
  itemRoot: THREE.Object3D,
): LayoutHit | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const first = raycaster.intersectObjects(trainRoot.children, true)[0];
  if (!first) return null;
  const wreckAt = ancestorData(first.object, 'wreckAt') as LayoutHit | null | undefined;
  if (!wreckAt) return null;
  const item = firstHit(camera, ndc, itemRoot, ITEM_KEYS);
  return item && item.distance <= first.distance ? null : wreckAt;
}

function ancestorData(object: THREE.Object3D, key: string): unknown {
  let node: THREE.Object3D | null = object;
  while (node) {
    if (node.userData[key] !== undefined) return node.userData[key];
    node = node.parent;
  }
  return undefined;
}

/**
 * Fallback picker using centreline distance when a ray misses thin meshes. `x` and `y`
 * are on the table, so raised track, which is drawn elsewhere on screen, is skipped.
 */
export function nearestPiece(layout: Layout, x: number, y: number): PlacedPiece | null {
  let best: PlacedPiece | null = null;
  let bestDist = TRACK_WIDTH_MM * 0.75;
  for (const piece of layout.pieces) {
    for (const route of geometryOf(piece).routes) {
      const profile = routeProfile(piece, route);
      const deck = Math.max(...[0, 0.5, 1].map((t) => profileHeight(profile, t)));
      if (piece.z + deck > LOW_DECK_MM) continue;
      const points = sampleCenterline(transformSegments(piece, route.segments), 8);
      for (const point of points) {
        const dist = Math.hypot(point.x - x, point.y - y);
        if (dist < bestDist) {
          best = piece;
          bestDist = dist;
        }
      }
    }
  }
  return best;
}

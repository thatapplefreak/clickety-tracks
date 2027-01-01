import * as THREE from 'three';
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import type { Layout, PlacedPiece } from '../layout/types';
import { threeToLayout } from './coords';

const UP = new THREE.Vector3(0, 1, 0);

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
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  for (const hit of raycaster.intersectObjects(root.children, true)) {
    const id = ancestorData(hit.object, 'pieceId');
    if (typeof id === 'string') {
      return { id, ...threeToLayout(hit.point.x, hit.point.y, hit.point.z) };
    }
  }
  return null;
}

/** Where a new piece goes: the track point under the pointer, or else the table. */
export function placementPoint(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  trackRoot: THREE.Object3D,
): LayoutHit | null {
  const hit = hitPiece(camera, ndc, trackRoot);
  return hit ? { x: hit.x, y: hit.y } : hitTable(camera, ndc);
}

/**
 * Simulation position of the wrecked vehicle under the pointer. A toppled body is
 * drawn beside its track, so the point the ray struck can be far from that position.
 */
export function hitWreckedVehicle(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  trainRoot: THREE.Object3D,
): LayoutHit | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const first = raycaster.intersectObjects(trainRoot.children, true)[0];
  if (!first) return null;
  const wreckAt = ancestorData(first.object, 'wreckAt') as LayoutHit | null | undefined;
  return wreckAt ?? null;
}

function ancestorData(object: THREE.Object3D, key: string): unknown {
  let node: THREE.Object3D | null = object;
  while (node) {
    if (node.userData[key] !== undefined) return node.userData[key];
    node = node.parent;
  }
  return undefined;
}

/** Fallback picker using centreline distance when a ray misses thin meshes. */
export function nearestPiece(layout: Layout, x: number, y: number): PlacedPiece | null {
  let best: PlacedPiece | null = null;
  let bestDist = TRACK_WIDTH_MM * 0.75;
  for (const piece of layout.pieces) {
    for (const route of geometryOf(piece).routes) {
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

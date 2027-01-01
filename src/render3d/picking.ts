import * as THREE from 'three';
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import type { Layout, PlacedPiece } from '../layout/types';
import { threeToLayout } from './coords';

const TABLE_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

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

export function hitTable(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
): { x: number; y: number } | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(TABLE_PLANE, point)) return null;
  const layout = threeToLayout(point.x, point.y, point.z);
  return { x: layout.x, y: layout.y };
}

export function hitPieceId(
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  root: THREE.Object3D,
): string | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(root.children, true);
  for (const hit of hits) {
    let node: THREE.Object3D | null = hit.object;
    while (node) {
      const id = node.userData.pieceId;
      if (typeof id === 'string') return id;
      node = node.parent;
    }
  }
  return null;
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

import * as THREE from 'three';
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { presetOf } from '../layout/objects';
import type { Layout, TableSize } from '../layout/types';
import { layoutToThree } from './coords';
import { sampleElevatedRoute } from './elevation';
import { pieceHeadroomMm } from './structures';

/** Direction the default view looks from: front right, about 38 degrees up. */
const VIEW_TURN_RAD = 0.5;
const VIEW_CLIMB_RAD = 0.66;
/** Share of the half-view the layout may fill. The toolbar covers the bottom. */
const FILL = { side: 0.92, top: 0.84, bottom: 0.74 };
/** Orbit target height, about the deck of table-level track. */
const TARGET_HEIGHT_MM = 12;
/** Nearer than this, a single piece would look like a real railway. */
const MIN_FIT_MM = 520;
const TRAIN_HEADROOM_MM = 50;
const OBJECT_HEIGHT_MM = 70;

/** Lowest camera angle, from straight up. It keeps the view above the table. */
export const MAX_POLAR_RAD = Math.PI * 0.46;
export const MIN_DISTANCE_MM = 140;

export interface CameraFit {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** Points in the 3D scene that a view of the whole layout has to show. */
export function layoutPoints(layout: Layout): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const add = (x: number, y: number, z: number): void => {
    const at = layoutToThree(x, y, z);
    points.push(new THREE.Vector3(at.x, at.y, at.z));
  };
  const side = TRACK_WIDTH_MM / 2 + 6;
  for (const piece of layout.pieces) {
    const headroom = Math.max(pieceHeadroomMm(piece), TRAIN_HEADROOM_MM);
    for (const route of geometryOf(piece).routes) {
      for (const at of sampleElevatedRoute(piece, route.segments, 50, route)) {
        for (const reach of [-side, side]) {
          const x = at.x - Math.sin(at.heading) * reach;
          const y = at.y + Math.cos(at.heading) * reach;
          add(x, y, piece.z);
          add(x, y, Math.max(piece.z + headroom, at.z + TRAIN_HEADROOM_MM));
        }
      }
    }
  }
  for (const object of layout.objects) {
    const { widthMm, depthMm } = presetOf(object);
    const reach = Math.max(widthMm, depthMm) / 2;
    for (const [dx, dy] of [
      [-reach, -reach],
      [reach, -reach],
      [-reach, reach],
      [reach, reach],
    ] as const) {
      add(object.x + dx, object.y + dy, object.z);
      add(object.x + dx, object.y + dy, object.z + OBJECT_HEIGHT_MM);
    }
  }
  if (points.length === 0) {
    const w = layout.table.widthMm / 2;
    const d = layout.table.depthMm / 2;
    for (const x of [-w, w]) for (const y of [-d, d]) add(x, y, 0);
  }
  return points;
}

/**
 * Nearest camera on the default angle that shows every point. `aspect` is canvas width
 * over height, so a tall narrow window moves the camera back.
 */
export function fitCamera(
  points: THREE.Vector3[],
  fovDeg: number,
  aspect: number,
): CameraFit {
  const back = new THREE.Vector3(
    Math.sin(VIEW_TURN_RAD) * Math.cos(VIEW_CLIMB_RAD),
    Math.sin(VIEW_CLIMB_RAD),
    Math.cos(VIEW_TURN_RAD) * Math.cos(VIEW_CLIMB_RAD),
  );
  const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
  const up = new THREE.Vector3().crossVectors(back, right);
  const tall = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const wide = tall * aspect;
  // Each side of the view is a plane through the camera. `b` is distance toward it.
  const side = limits(points, right, back, wide * FILL.side, wide * FILL.side);
  const height = limits(points, up, back, tall * FILL.top, tall * FILL.bottom);
  const b = Math.max(side.nearest, height.nearest);
  const position = new THREE.Vector3()
    .addScaledVector(right, side.centre(b))
    .addScaledVector(up, height.centre(b))
    .addScaledVector(back, b);
  const target = alongView(position, back);
  const short = MIN_FIT_MM - position.distanceTo(target);
  if (short > 0) position.addScaledVector(back, short);
  return { position, target };
}

function alongView(position: THREE.Vector3, back: THREE.Vector3): THREE.Vector3 {
  const reach = Math.max(0, (position.y - TARGET_HEIGHT_MM) / back.y);
  return position.clone().addScaledVector(back, -reach);
}

/**
 * How near the camera may be for the points to stay between two edges of the view.
 * `plus` and `minus` are the slopes of the edges on either side of `axis`.
 */
function limits(
  points: THREE.Vector3[],
  axis: THREE.Vector3,
  back: THREE.Vector3,
  plus: number,
  minus: number,
): { nearest: number; centre: (b: number) => number } {
  let high = -Infinity;
  let low = -Infinity;
  for (const point of points) {
    const a = point.dot(axis);
    const depth = point.dot(back);
    high = Math.max(high, a + plus * depth);
    low = Math.max(low, -a + minus * depth);
  }
  return {
    nearest: (high + low) / (plus + minus),
    centre: (b) => (high - plus * b + (minus * b - low)) / 2,
  };
}

/** Keep the orbit target on the table, so panning cannot lose or sink the view. */
export function clampTarget(target: THREE.Vector3, table: TableSize): THREE.Vector3 {
  const clamp = THREE.MathUtils.clamp;
  return new THREE.Vector3(
    clamp(target.x, -table.widthMm / 2, table.widthMm / 2),
    clamp(target.y, 0, 120),
    clamp(target.z, -table.depthMm / 2, table.depthMm / 2),
  );
}

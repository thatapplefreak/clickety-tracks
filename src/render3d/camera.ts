// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { destinationPlan } from '../catalog/destinations';
import { footprintCorners, geometryOf } from '../catalog/geometry';
import { localPoint } from '../geometry/pose';
import { presetOf } from '../layout/objects';
import type { Layout } from '../layout/types';
import { layoutToThree } from './coords';
import { sampleElevatedRoute } from '../geometry/elevatedRoute';
import { objectHeightMm } from './scenery';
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

/** Lowest camera angle, from straight up. It keeps the view above the table. */
export const MAX_POLAR_RAD = Math.PI * 0.46;
export const MIN_DISTANCE_MM = 140;

export interface CameraFit {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** A fitted camera and the limits that suit it. */
export interface ViewFrame {
  fit: CameraFit;
  /** Table and layout together. The orbit target stays inside, seen from above. */
  bounds: THREE.Box3;
  /** Farthest the user may zoom out. Far enough to see the whole table. */
  maxDistance: number;
  /** Far plane. Nothing in `bounds` is beyond it at any zoom. */
  far: number;
}

/** How many times farther than a view of everything the user may zoom out. */
const ZOOM_OUT = 2.5;

function tablePoints({ table }: Layout): THREE.Vector3[] {
  const w = table.widthMm / 2;
  const d = table.depthMm / 2;
  return [-w, w].flatMap((x) => [-d, d].map((z) => new THREE.Vector3(x, 0, z)));
}

/** Fit the layout, and work out how far the view may move from there. */
export function frameLayout(layout: Layout, fovDeg: number, aspect: number): ViewFrame {
  const points = layoutPoints(layout);
  const corners = tablePoints(layout);
  const fit = fitCamera(points, fovDeg, aspect);
  const table = fitCamera(corners, fovDeg, aspect);
  const reach = Math.max(
    fit.position.distanceTo(fit.target),
    table.position.distanceTo(table.target),
    layout.table.widthMm,
    layout.table.depthMm,
  );
  // With the fitted target inside, clamping never turns a fitted view.
  const bounds = new THREE.Box3().setFromPoints([...points, ...corners, fit.target]);
  const span = bounds.getSize(new THREE.Vector3()).length();
  const maxDistance = reach * ZOOM_OUT;
  return { fit, bounds, maxDistance, far: maxDistance + span * 2 };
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
    for (const { x, y } of footprintCorners(piece)) {
      add(x, y, piece.z);
      add(x, y, piece.z + headroom);
    }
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
    // Buildings with their own track reach farther to the side.
    for (const base of destinationPlan(piece.typeId)?.bases ?? []) {
      for (const x of [base.fromX, base.toX]) {
        for (const y of [base.fromY, base.toY]) {
          const at = localPoint(piece, { x, y });
          add(at.x, at.y, piece.z);
          add(at.x, at.y, piece.z + headroom);
        }
      }
    }
  }
  for (const object of layout.objects) {
    const { widthMm, depthMm } = presetOf(object);
    const reach = Math.max(widthMm, depthMm) / 2;
    const height = objectHeightMm(object);
    for (const [dx, dy] of [
      [-reach, -reach],
      [reach, -reach],
      [-reach, reach],
      [reach, reach],
    ] as const) {
      add(object.x + dx, object.y + dy, object.z);
      add(object.x + dx, object.y + dy, object.z + height);
    }
  }
  return points.length > 0 ? points : tablePoints(layout);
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

/** Keep the orbit target over `bounds`, so panning cannot lose or sink the view. */
export function clampTarget(target: THREE.Vector3, bounds: THREE.Box3): THREE.Vector3 {
  const clamp = THREE.MathUtils.clamp;
  return new THREE.Vector3(
    clamp(target.x, bounds.min.x, bounds.max.x),
    clamp(target.y, 0, 120),
    clamp(target.z, bounds.min.z, bounds.max.z),
  );
}

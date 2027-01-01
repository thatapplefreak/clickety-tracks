// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { routeLength } from '../geometry/paths';
import type { Layout, TrainState } from '../layout/types';
import { poseOnTrain, type PathHistory } from '../train/follower';
import { pitchAt } from '../geometry/elevatedRoute';

/** Front and rear wheels sit this fraction of the length from the middle. */
const WHEEL_REACH = 0.35;

export interface VehicleStance {
  /** Nose-up angle, radians. */
  pitch: number;
  /** Deck height midway between the wheels, or null when the path is not known. */
  z: number | null;
}

/**
 * How each vehicle stands on the track, from the heights under its wheels. Every
 * vehicle gets its own, since an engine can be on a ramp while its cars are not. On a
 * curved ramp the wheels carry the body, not the track under its middle.
 */
export function vehicleStances(
  layout: Layout,
  train: TrainState,
  history?: PathHistory,
): VehicleStance[] {
  let back = 0;
  return train.cars.map((car) => {
    const middle = back + car.lengthMm / 2;
    back += car.lengthMm + 6;
    const front = history?.poseBehind(middle - car.lengthMm * WHEEL_REACH);
    const rear = history?.poseBehind(middle + car.lengthMm * WHEEL_REACH);
    if (!front || !rear) return { pitch: enginePitch(layout, train), z: null };
    const run = Math.hypot(front.x - rear.x, front.y - rear.y);
    if (run < 1) return { pitch: 0, z: null };
    return {
      pitch: Math.atan2(front.z - rear.z, run),
      z: (front.z + rear.z) / 2,
    };
  });
}

function enginePitch(layout: Layout, train: TrainState): number {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece || !poseOnTrain(layout, train)) return 0;
  const route = geometryOf(piece).routes.find((item) => item.id === train.routeId);
  if (!route) return 0;
  const length = routeLength(route.segments);
  const pitch = pitchAt(piece, length > 0 ? train.distanceMm / length : 0, route);
  return train.direction > 0 ? pitch : -pitch;
}

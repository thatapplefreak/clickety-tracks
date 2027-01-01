// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { poseOnTrain } from './follower';
import type { Layout, TrainState } from '../layout/types';

const STOP_DISTANCE_MM = 96;
/**
 * Trains this far apart in height are on separate levels. Trains following each other
 * are only compared within 78 mm, where the steepest track climbs about 39 mm. Two
 * levels are 64 mm apart.
 */
export const LEVEL_CLEARANCE_MM = 40;

/** Slow a train that is climbing, and stop it if another engine is too close ahead. */
export function trafficDelta(
  layout: Layout,
  train: TrainState,
  others: TrainState[],
  baseDeltaMm: number,
): number {
  const pose = poseOnTrain(layout, train);
  if (!pose) return 0;
  let delta = baseDeltaMm * gradeFactor(layout, train);
  for (const other of others) {
    if (other.id === train.id) continue;
    const otherPose = poseOnTrain(layout, other);
    if (!otherPose) continue;
    if (Math.abs(otherPose.z - pose.z) >= LEVEL_CLEARANCE_MM) continue;
    const dx = otherPose.x - pose.x;
    const dy = otherPose.y - pose.y;
    const ahead = dx * Math.cos(pose.heading) + dy * Math.sin(pose.heading);
    const gap = Math.hypot(dx, dy);
    if (ahead > 0 && gap < STOP_DISTANCE_MM) {
      return 0;
    }
    if (ahead > 0 && gap < STOP_DISTANCE_MM + delta) {
      delta = Math.max(0, gap - STOP_DISTANCE_MM);
    }
  }
  return delta;
}

export function gradeFactor(layout: Layout, train: TrainState): number {
  const here = poseOnTrain(layout, train);
  if (!here) return 1;
  const step = 10;
  const next = {
    ...train,
    distanceMm: train.distanceMm + train.direction * step,
  };
  const ahead = poseOnTrain(layout, next);
  if (!ahead) return 1;
  const climb = ahead.z - here.z;
  if (Math.abs(climb) < 0.15) return 1;
  const grade = climb / step;
  if (grade > 0) return Math.max(0.42, 1 - grade * 1.6);
  return Math.min(1.28, 1 - grade * 0.9);
}

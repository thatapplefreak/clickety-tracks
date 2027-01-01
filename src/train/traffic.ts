import { poseOnTrain } from './follower';
import type { Layout, TrainState } from '../layout/types';

const STOP_DISTANCE_MM = 96;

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
  if (climb > 0.4) return 0.55;
  if (climb < -0.4) return 1.12;
  return 1;
}

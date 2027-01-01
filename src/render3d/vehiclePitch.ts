import type { Layout, TrainState } from '../layout/types';
import { poseOnTrain, type PathHistory } from '../train/follower';
import { rampPitch } from '../geometry/elevatedRoute';

/** Front and rear wheels sit this fraction of the length from the middle. */
const WHEEL_REACH = 0.35;

/**
 * Nose-up pitch of each vehicle, from the track heights under its wheels. Every
 * vehicle gets its own, since an engine can be on a ramp while its cars are not.
 */
export function vehiclePitches(
  layout: Layout,
  train: TrainState,
  history?: PathHistory,
): number[] {
  let back = 0;
  return train.cars.map((car) => {
    const middle = back + car.lengthMm / 2;
    back += car.lengthMm + 6;
    const front = history?.poseBehind(middle - car.lengthMm * WHEEL_REACH);
    const rear = history?.poseBehind(middle + car.lengthMm * WHEEL_REACH);
    if (!front || !rear) return enginePitch(layout, train);
    const run = Math.hypot(front.x - rear.x, front.y - rear.y);
    return run < 1 ? 0 : Math.atan2(front.z - rear.z, run);
  });
}

function enginePitch(layout: Layout, train: TrainState): number {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece || !poseOnTrain(layout, train)) return 0;
  const pitch = rampPitch(piece);
  return train.direction > 0 ? pitch : -pitch;
}

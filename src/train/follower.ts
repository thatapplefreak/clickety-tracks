import { geometryOf } from '../catalog/geometry';
import { routeLength, sampleRoute } from '../geometry/paths';
import { chooseRoute, findRoute, nextHop, orientedRouteSegments } from '../layout/graph';
import { newId } from '../layout/ids';
import type { Layout, TrainCar, TrainState } from '../layout/types';

export interface ConsistPose {
  kind: TrainCar['kind'];
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface PathSample {
  x: number;
  y: number;
  z: number;
  heading: number;
}

const DEFAULT_CARS: TrainCar[] = [
  { kind: 'engine', lengthMm: 78 },
  { kind: 'car', lengthMm: 62 },
  { kind: 'car', lengthMm: 62 },
];

export function createTrainOnLayout(
  layout: Layout,
  cars: TrainCar[] = DEFAULT_CARS,
): TrainState | null {
  const piece = layout.pieces[0];
  if (!piece) return null;
  const type = geometryOf(piece);
  const startConnector = type.connectors[0];
  if (!startConnector) return null;
  const chosen = chooseRoute(piece, startConnector.id);
  if (!chosen) return null;
  const length = routeLength(orientedRouteSegments(piece, chosen.route, false));
  return {
    id: layout.trains[0]?.id ?? newId('train'),
    pieceId: piece.id,
    routeId: chosen.route.id,
    distanceMm: chosen.reversed ? length : 0,
    direction: chosen.reversed ? -1 : 1,
    cars: layout.trains[0]?.cars ?? cars,
  };
}

function pieceById(layout: Layout, pieceId: string) {
  return layout.pieces.find((item) => item.id === pieceId);
}

function forwardLength(layout: Layout, train: TrainState): number {
  const piece = pieceById(layout, train.pieceId);
  if (!piece) return 0;
  return routeLength(
    orientedRouteSegments(piece, findRoute(piece, train.routeId), false),
  );
}

function enterNext(
  layout: Layout,
  train: TrainState,
  leaveConnectorId: string,
): TrainState | null {
  const hop = nextHop(layout, train.pieceId, leaveConnectorId);
  if (!hop) return null;
  const nextPiece = pieceById(layout, hop.pieceId);
  if (!nextPiece) return null;
  const chosen = chooseRoute(nextPiece, hop.fromConnectorId);
  if (!chosen) return null;
  const length = routeLength(orientedRouteSegments(nextPiece, chosen.route, false));
  const enteringAtFrom = hop.fromConnectorId === chosen.route.from;
  return {
    ...train,
    pieceId: hop.pieceId,
    routeId: hop.routeId,
    distanceMm: enteringAtFrom ? 0 : length,
    direction: enteringAtFrom ? 1 : -1,
  };
}

export function advanceTrain(
  layout: Layout,
  train: TrainState,
  deltaMm: number,
): TrainState {
  if (layout.pieces.length === 0) return train;
  let next = { ...train };
  let remaining = Math.max(0, deltaMm);
  let guard = 0;

  while (remaining > 1e-6 && guard < 80) {
    guard += 1;
    const length = forwardLength(layout, next);
    if (length <= 0) break;
    const piece = pieceById(layout, next.pieceId);
    if (!piece) break;
    const route = findRoute(piece, next.routeId);

    if (next.direction > 0) {
      const room = length - next.distanceMm;
      if (remaining <= room) {
        next = { ...next, distanceMm: next.distanceMm + remaining };
        break;
      }
      remaining -= room;
      const hopped = enterNext(layout, next, route.to);
      if (!hopped) {
        next = { ...next, distanceMm: length, direction: -1 };
        continue;
      }
      next = hopped;
    } else {
      const room = next.distanceMm;
      if (remaining <= room) {
        next = { ...next, distanceMm: next.distanceMm - remaining };
        break;
      }
      remaining -= room;
      const hopped = enterNext(layout, next, route.from);
      if (!hopped) {
        next = { ...next, distanceMm: 0, direction: 1 };
        continue;
      }
      next = hopped;
    }
  }

  return next;
}

export function poseOnTrain(layout: Layout, train: TrainState): ConsistPose | null {
  const piece = pieceById(layout, train.pieceId);
  if (!piece) return null;
  const route = findRoute(piece, train.routeId);
  const length = routeLength(orientedRouteSegments(piece, route, false));
  const sample = sampleRoute(
    orientedRouteSegments(piece, route, false),
    Math.min(length, Math.max(0, train.distanceMm)),
  );
  const rise = geometryOf(piece).riseMm ?? 0;
  const t = length === 0 ? 0 : train.distanceMm / length;
  const z =
    piece.z + (train.direction > 0 || route.from === 'a' ? rise * t : rise * (1 - t));
  return {
    kind: 'engine',
    x: sample.position.x,
    y: sample.position.y,
    z,
    heading: train.direction > 0 ? sample.heading : sample.heading + Math.PI,
  };
}

/** Record recent engine poses so cars keep the path they actually travelled. */
export class PathHistory {
  private samples: PathSample[] = [];

  clear(): void {
    this.samples = [];
  }

  push(pose: ConsistPose, minStepMm = 2): void {
    const last = this.samples[this.samples.length - 1];
    if (last && Math.hypot(pose.x - last.x, pose.y - last.y) < minStepMm) {
      this.samples[this.samples.length - 1] = {
        x: pose.x,
        y: pose.y,
        z: pose.z,
        heading: pose.heading,
      };
      return;
    }
    this.samples.push({ x: pose.x, y: pose.y, z: pose.z, heading: pose.heading });
    if (this.samples.length > 4000) this.samples.shift();
  }

  seed(layout: Layout, train: TrainState): void {
    this.clear();
    let cursor = train;
    const poses: ConsistPose[] = [];
    for (let i = 0; i < 80; i += 1) {
      const pose = poseOnTrain(layout, cursor);
      if (pose) poses.push(pose);
      cursor = advanceTrain(
        layout,
        { ...cursor, direction: cursor.direction > 0 ? -1 : 1 },
        8,
      );
      cursor = { ...cursor, direction: train.direction };
    }
    for (const pose of poses.reverse()) this.push(pose, 0);
  }

  poseBehind(backMm: number): PathSample | null {
    if (this.samples.length === 0) return null;
    let remaining = backMm;
    for (let i = this.samples.length - 1; i > 0; i -= 1) {
      const a = this.samples[i]!;
      const b = this.samples[i - 1]!;
      const step = Math.hypot(a.x - b.x, a.y - b.y);
      if (remaining <= step) {
        const t = step === 0 ? 0 : remaining / step;
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          heading: a.heading,
        };
      }
      remaining -= step;
    }
    return this.samples[0] ?? null;
  }
}

export function consistPoses(
  layout: Layout,
  train: TrainState,
  history?: PathHistory,
): ConsistPose[] {
  const poses: ConsistPose[] = [];
  let back = 0;
  for (const car of train.cars) {
    const offset = back + car.lengthMm / 2;
    if (history) {
      const sample = history.poseBehind(offset);
      if (sample) {
        poses.push({ kind: car.kind, ...sample });
      }
    } else {
      const behind = advanceTrain(
        layout,
        { ...train, direction: train.direction > 0 ? -1 : 1 },
        offset,
      );
      const pose = poseOnTrain(layout, { ...behind, direction: train.direction });
      if (pose) poses.push({ ...pose, kind: car.kind });
    }
    back += car.lengthMm + 6;
  }
  return poses;
}

export function ensureTrain(layout: Layout): Layout {
  return layout;
}

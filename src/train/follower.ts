import { geometryOf } from '../catalog/geometry';
import { routeLength, sampleRoute } from '../geometry/paths';
import { chooseRoute, findRoute, nextHop, orientedRouteSegments } from '../layout/graph';
import { worldConnectors } from '../geometry/pose';
import { newId } from '../layout/ids';
import type { Layout, TrainCar, TrainState } from '../layout/types';

export interface ConsistPose {
  kind: TrainCar['kind'];
  x: number;
  y: number;
  z: number;
  heading: number;
  roll?: number;
  squash?: number;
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
  pieceIndex = 0,
  trainIndex = 0,
): TrainState | null {
  const piece = layout.pieces[pieceIndex] ?? layout.pieces[0];
  if (!piece) return null;
  const type = geometryOf(piece);
  const startConnector = type.connectors[0];
  if (!startConnector) return null;
  const chosen = chooseRoute(piece, startConnector.id);
  if (!chosen) return null;
  const length = routeLength(orientedRouteSegments(piece, chosen.route, false));
  const saved = layout.trains[trainIndex];
  const direction = saved?.direction ?? (chosen.reversed ? -1 : 1);
  return {
    id: saved?.id ?? newId('train'),
    pieceId: piece.id,
    routeId: chosen.route.id,
    distanceMm: chosen.reversed ? length : Math.min(length * 0.35, 40),
    direction,
    cars: saved?.cars ?? cars,
    motion: 'running',
    wreckT: 0,
    speedMmS: saved?.speedMmS ?? 90,
    targetSpeedMmS: saved?.speedMmS ?? 90,
  };
}

export function createTrainsOnLayout(layout: Layout): TrainState[] {
  const trains: TrainState[] = [];
  const count = Math.max(1, layout.trains.length);
  const roomForTwo = layout.pieces.length >= 6;
  const spawnCount = roomForTwo ? count : Math.min(1, count);
  for (let i = 0; i < spawnCount; i += 1) {
    const pieceIndex = Math.min(
      layout.pieces.length - 1,
      Math.floor((layout.pieces.length * i) / Math.max(1, spawnCount)),
    );
    const train = createTrainOnLayout(layout, DEFAULT_CARS, pieceIndex, i);
    if (train) trains.push(train);
  }
  return trains;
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
  if ((train.motion ?? 'running') !== 'running') return train;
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
        next = { ...next, distanceMm: length };
        break;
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
        next = { ...next, distanceMm: 0 };
        break;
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
  const t = length === 0 ? 0 : train.distanceMm / length;
  const ends = worldConnectors(piece, geometryOf(piece));
  const from = ends.find((connector) => connector.connectorId === route.from);
  const to = ends.find((connector) => connector.connectorId === route.to);
  const z =
    from && to
      ? from.z + (to.z - from.z) * t
      : piece.z + (geometryOf(piece).riseMm ?? 0) * t;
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

  push(pose: ConsistPose, minStepMm = 0.4): void {
    const last = this.samples[this.samples.length - 1];
    const moved = last ? Math.hypot(pose.x - last.x, pose.y - last.y) : Infinity;
    if (last && moved < minStepMm) return;
    this.samples.push({ x: pose.x, y: pose.y, z: pose.z, heading: pose.heading });
    if (this.samples.length > 4000) this.samples.shift();
  }

  seed(layout: Layout, train: TrainState): void {
    this.clear();
    let cursor: TrainState = {
      ...train,
      direction: train.direction > 0 ? -1 : 1,
    };
    const poses: ConsistPose[] = [];
    for (let i = 0; i < 80; i += 1) {
      const pose = poseOnTrain(layout, {
        ...cursor,
        direction: train.direction,
      });
      if (pose) poses.push(pose);
      cursor = advanceTrain(layout, cursor, 8);
    }
    for (const pose of poses.reverse()) this.push(pose, 0);
    const now = poseOnTrain(layout, train);
    if (now) this.push(now, 0);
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
  if (
    train.wreck &&
    (train.motion === 'derailing' ||
      train.motion === 'crashing' ||
      train.motion === 'toppled')
  ) {
    return train.wreck.map((pose) => ({
      kind: pose.kind,
      x: pose.x + Math.cos(pose.heading + Math.PI / 2) * pose.sideOffsetMm,
      y: pose.y + Math.sin(pose.heading + Math.PI / 2) * pose.sideOffsetMm,
      z: pose.z,
      heading: pose.heading + pose.yaw,
      roll: pose.roll,
      squash: pose.squash,
    }));
  }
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

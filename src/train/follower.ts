// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { routeLength, sampleRoute } from '../geometry/paths';
import { chooseRoute, findRoute, nextHop, orientedRouteSegments } from '../layout/graph';
import { worldZ } from '../geometry/pose';
import { profileHeight } from '../geometry/profile';
import { routeProfile } from '../layout/elevation';
import { newId } from '../layout/ids';
import { isRaised } from '../layout/lifting';
import type { Layout, TrackSpot, TrainCar, TrainState } from '../layout/types';
import { overGap } from './gap';

export interface ConsistPose {
  kind: TrainCar['kind'];
  x: number;
  y: number;
  z: number;
  heading: number;
  roll?: number;
  squash?: number;
  /** Set on a wreck that fell through a raised bridge. */
  fell?: boolean;
}

export interface PathSample {
  x: number;
  y: number;
  z: number;
  heading: number;
}

/** Space between two coupled vehicles. */
export const COUPLER_GAP_MM = 6;

/** Nose of the first vehicle to the back of the last one. */
export function consistLength(cars: TrainCar[]): number {
  const gaps = COUPLER_GAP_MM * Math.max(0, cars.length - 1);
  return cars.reduce((sum, car) => sum + car.lengthMm, gaps);
}

export function hasEngine(train: { cars: TrainCar[] }): boolean {
  return train.cars.some((car) => car.kind === 'engine');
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
  const placedCars = saved?.cars ?? cars;
  // Cars with no engine, and parked engines, stand where they are put.
  const drives = hasEngine({ cars: placedCars }) && !saved?.parked;
  const speed = drives ? (saved?.speedMmS ?? 90) : 0;
  return {
    id: saved?.id ?? newId('train'),
    pieceId: piece.id,
    routeId: chosen.route.id,
    distanceMm: chosen.reversed ? length : Math.min(length * 0.35, 40),
    direction,
    cars: placedCars,
    motion: 'running',
    wreckT: 0,
    speedMmS: speed,
    targetSpeedMmS: saved?.speedMmS ?? 90,
    ...(saved?.speedMmS === undefined ? {} : { savedSpeedMmS: saved.speedMmS }),
    ...(saved?.parked ? { parked: true } : {}),
  };
}

/** The live trains of a layout: none when every train has been removed from it. */
export function createTrainsOnLayout(layout: Layout): TrainState[] {
  const trains: TrainState[] = [];
  const count = layout.trains.length;
  const roomForTwo = layout.pieces.length >= 6;
  const spawnCount = roomForTwo ? count : Math.min(1, count);
  for (let i = 0; i < spawnCount; i += 1) {
    const pieceIndex = Math.min(
      layout.pieces.length - 1,
      Math.floor((layout.pieces.length * i) / Math.max(1, spawnCount)),
    );
    const train = clearOfBridges(layout, pieceIndex, i);
    if (train) trains.push(train);
  }
  return trains;
}

/** Place a train on this piece, or on the next one where it is not over a raised bridge. */
function clearOfBridges(
  layout: Layout,
  pieceIndex: number,
  trainIndex: number,
): TrainState | null {
  const count = layout.pieces.length;
  const place = (at: number) =>
    createTrainOnLayout(layout, DEFAULT_CARS, at % count, trainIndex);
  const first = place(pieceIndex);
  if (!layout.pieces.some(isRaised)) return first;
  for (let i = 0; i < count; i += 1) {
    const train = place(pieceIndex + i);
    if (!train) continue;
    const poses = consistPoses(layout, train);
    if (!overGap(layout, train.cars, poses).includes(true)) return train;
  }
  return first;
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
  const along =
    (sample.position.x - piece.x) * Math.cos(piece.rotation) +
    (sample.position.y - piece.y) * Math.sin(piece.rotation);
  const z = worldZ(piece, profileHeight(routeProfile(piece, route), t), along);
  return {
    kind: 'engine',
    x: sample.position.x,
    y: sample.position.y,
    z,
    heading: train.direction > 0 ? sample.heading : sample.heading + Math.PI,
  };
}

/** The spot this far behind a train's nose, found by walking back along the track. */
export function spotBehind(layout: Layout, train: TrackSpot, backMm: number): TrackSpot {
  const back = advanceTrain(
    layout,
    {
      id: '',
      cars: [],
      pieceId: train.pieceId,
      routeId: train.routeId,
      distanceMm: train.distanceMm,
      direction: opposite(train.direction),
    },
    backMm,
  );
  return {
    pieceId: back.pieceId,
    routeId: back.routeId,
    distanceMm: back.distanceMm,
    direction: opposite(back.direction),
  };
}

export function poseAt(layout: Layout, spot: TrackSpot): ConsistPose | null {
  return poseOnTrain(layout, { id: '', cars: [], ...spot });
}

export function opposite(direction: 1 | -1): 1 | -1 {
  return direction > 0 ? -1 : 1;
}

/** Record recent engine poses so cars keep the path they actually travelled. */
export class PathHistory {
  private samples: (PathSample & { spot?: TrackSpot })[] = [];

  clear(): void {
    this.samples = [];
  }

  push(pose: ConsistPose, minStepMm = 0.4, spot?: TrackSpot): void {
    const last = this.samples[this.samples.length - 1];
    const moved = last ? Math.hypot(pose.x - last.x, pose.y - last.y) : Infinity;
    if (last && moved < minStepMm) return;
    const { x, y, z, heading } = pose;
    this.samples.push({
      x,
      y,
      z,
      heading,
      ...(spot
        ? {
            spot: {
              pieceId: spot.pieceId,
              routeId: spot.routeId,
              distanceMm: spot.distanceMm,
              direction: spot.direction,
            },
          }
        : {}),
    });
    if (this.samples.length > 4000) this.samples.shift();
  }

  seed(layout: Layout, train: TrainState): void {
    this.clear();
    let cursor: TrainState = {
      ...train,
      direction: train.direction > 0 ? -1 : 1,
    };
    const spots: TrackSpot[] = [];
    const steps = Math.max(80, Math.ceil(consistLength(train.cars) / 8) + 10);
    for (let i = 0; i < steps; i += 1) {
      // The way along a route can change from piece to piece.
      spots.push({ ...cursor, direction: opposite(cursor.direction) });
      cursor = advanceTrain(layout, { ...cursor, motion: 'running' }, 8);
    }
    for (const spot of [...spots.reverse(), train]) {
      const pose = poseAt(layout, {
        pieceId: spot.pieceId,
        routeId: spot.routeId,
        distanceMm: spot.distanceMm,
        direction: spot.direction,
      });
      if (pose) this.push(pose, 0, spot);
    }
  }

  /** True when the recorded path is at least this long. */
  covers(backMm: number): boolean {
    return this.split(backMm).enough;
  }

  /** Where a point behind the nose stands on the track, along the path it travelled. */
  spotBehind(layout: Layout, backMm: number): TrackSpot | null {
    const { index, remaining, enough } = this.split(backMm);
    const spot = this.samples[index]?.spot;
    return enough && spot ? spotBehind(layout, spot, remaining) : null;
  }

  /** Pieces under the path from the nose back to this distance. */
  piecesBehind(backMm: number): Set<string> {
    const { index } = this.split(backMm);
    const ids = new Set<string>();
    for (let i = Math.max(0, index); i < this.samples.length; i += 1) {
      const id = this.samples[i]!.spot?.pieceId;
      if (id) ids.add(id);
    }
    return ids;
  }

  /** The path of a vehicle whose nose is this far behind. */
  behind(layout: Layout, backMm: number): PathHistory {
    const result = new PathHistory();
    const { index } = this.split(backMm);
    result.samples = this.samples.slice(0, Math.max(0, index));
    result.pushSpot(layout, this.spotBehind(layout, backMm));
    return result;
  }

  /** The same stretch of path, for a consist that now faces the other way. */
  turned(layout: Layout, lengthMm: number): PathHistory {
    const result = new PathHistory();
    const { index } = this.split(lengthMm);
    for (const sample of this.samples.slice(index).reverse()) {
      if (sample.spot) result.pushSpot(layout, turnSpot(sample.spot));
    }
    const tail = this.spotBehind(layout, lengthMm);
    if (tail) result.pushSpot(layout, turnSpot(tail));
    return result;
  }

  /** Put another path behind the front `lengthMm` of this one. */
  joined(layout: Layout, lengthMm: number, behind: PathHistory): PathHistory {
    const result = new PathHistory();
    const { index } = this.split(lengthMm);
    result.samples = [...behind.samples];
    result.pushSpot(layout, this.spotBehind(layout, lengthMm));
    result.samples.push(...this.samples.slice(index));
    return result;
  }

  private pushSpot(layout: Layout, spot: TrackSpot | null): void {
    const pose = spot && poseAt(layout, spot);
    if (pose) this.push(pose, 0, spot);
  }

  /** The newest sample at or ahead of this distance back, and what is left from it. */
  private split(backMm: number): { index: number; remaining: number; enough: boolean } {
    let remaining = Math.max(0, backMm);
    for (let i = this.samples.length - 1; i > 0; i -= 1) {
      const a = this.samples[i]!;
      const b = this.samples[i - 1]!;
      const step = Math.hypot(a.x - b.x, a.y - b.y);
      if (remaining <= step) return { index: i, remaining, enough: true };
      remaining -= step;
    }
    return { index: 0, remaining, enough: this.samples.length > 0 && remaining < 1e-6 };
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
    const { x, y, z, heading } = this.samples[0]!;
    return { x, y, z, heading };
  }
}

function turnSpot(spot: TrackSpot): TrackSpot {
  return { ...spot, direction: opposite(spot.direction) };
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
      ...(pose.fell ? { fell: true } : {}),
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
      const pose = poseAt(layout, spotBehind(layout, train, offset));
      if (pose) poses.push({ ...pose, kind: car.kind });
    }
    back += car.lengthMm + COUPLER_GAP_MM;
  }
  return poses;
}

export function ensureTrain(layout: Layout): Layout {
  return layout;
}

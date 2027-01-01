// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf, hasSeparateTracks, isDeadEnd, routeAt } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import { findRoute, nextHop, orientedRouteSegments } from '../layout/graph';
import { findConnection } from '../layout/connections';
import { fallsThrough, type OpenTest } from './gap';
import { LEVEL_CLEARANCE_MM } from './traffic';
import type { Layout, PlacedPiece, TrainState, WreckPose } from '../layout/types';
import {
  consistPoses,
  createTrainOnLayout,
  createTrainsOnLayout,
  poseOnTrain,
  type PathHistory,
} from './follower';

const DERAIL_SECONDS = 0.85;
const CRASH_SECONDS = 0.95;
const CRASH_DISTANCE_MM = 78;
const KNOCKBACK_MM = 22;
const SAME_HEIGHT_MM = 8;
const CAR_WIDTH_MM = 32;
/** Roll of a fully toppled vehicle. Views draw this as lying flat on its side. */
export const TOPPLED_ROLL_RAD = (Math.PI / 2) * 0.96;

export function isBufferStop(
  layout: Layout,
  train: Pick<TrainState, 'pieceId' | 'routeId' | 'direction'>,
): boolean {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece) return false;
  const route = findRoute(piece, train.routeId);
  return stopsAtEnd(piece, train.direction > 0 ? route.to : route.from);
}

/** True when a train can stop safely at this end of a piece with no track beyond it. */
export function stopsAtEnd(piece: PlacedPiece, exitConnectorId: string): boolean {
  const buffer =
    geometryOf(piece).category === 'buffer' || piece.typeId === 'buffer_stop';
  return buffer || isDeadEnd(piece, exitConnectorId);
}

export function atOpenEnd(layout: Layout, train: TrainState): boolean {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece) return true;
  const route = findRoute(piece, train.routeId);
  const length = orientedLength(layout, train);
  const leaveId = train.direction > 0 ? route.to : route.from;
  const atEnd =
    train.direction > 0 ? train.distanceMm >= length - 0.4 : train.distanceMm <= 0.4;
  if (!atEnd) return false;
  return (
    !findConnection(layout.connections, piece.id, leaveId) &&
    !nextHop(layout, piece.id, leaveId)
  );
}

export function beginDerail(
  layout: Layout,
  train: TrainState,
  history?: PathHistory,
): TrainState {
  const poses = fallbackPoses(layout, train, history);
  const heading = poses[0]?.heading ?? 0;
  return {
    ...train,
    motion: 'derailing',
    wreckT: 0,
    wreck: poses.map((pose, index) =>
      startWreck(pose, heading, index, 10 + index * 4, 0),
    ),
    wreckOrigin: poses.map((pose, index) =>
      startWreck(pose, heading, index, 10 + index * 4, 0),
    ),
    knockX: Math.cos(heading) * 16,
    knockY: Math.sin(heading) * 16,
  };
}

export function beginCrash(
  layout: Layout,
  train: TrainState,
  other: TrainState,
  history?: PathHistory,
): TrainState {
  const pose = poseOnTrain(layout, train) ?? consistPoses(layout, train, history)[0];
  const otherPose = poseOnTrain(layout, other);
  const dx = (pose?.x ?? 0) - (otherPose?.x ?? 0);
  const dy = (pose?.y ?? 0) - (otherPose?.y ?? 0);
  const len = Math.hypot(dx, dy) || 1;
  const poses = fallbackPoses(layout, train, history);
  return {
    ...train,
    motion: 'crashing',
    wreckT: 0,
    wreck: poses.map((item, index) =>
      startWreck(item, item.heading, index, 6, (index % 2 === 0 ? 1 : -1) * 0.18),
    ),
    wreckOrigin: poses.map((item, index) =>
      startWreck(item, item.heading, index, 6, (index % 2 === 0 ? 1 : -1) * 0.18),
    ),
    knockX: (dx / len) * KNOCKBACK_MM,
    knockY: (dy / len) * KNOCKBACK_MM,
  };
}

/**
 * First pair of trains that have hit each other. Trains on the same or joined pieces
 * crash when their engines are close. Others are only near each other, on another track
 * or above it, so their vehicles must touch. `skip` leaves out pairs the caller has
 * already dealt with, and `historyOf` gives the way a train came.
 */
export function detectCrash(
  layout: Layout,
  trains: TrainState[],
  skip: (left: TrainState, right: TrainState) => boolean = () => false,
  historyOf: (train: TrainState) => PathHistory | undefined = () => undefined,
): [TrainState, TrainState] | null {
  const live = trains.filter(
    (train) => (train.motion ?? 'running') === 'running' || train.motion === 'stopped',
  );
  for (let i = 0; i < live.length; i += 1) {
    for (let j = i + 1; j < live.length; j += 1) {
      const left = live[i]!;
      const right = live[j]!;
      if (skip(left, right)) continue;
      const a = poseOnTrain(layout, left);
      const b = poseOnTrain(layout, right);
      if (!a || !b) continue;
      if (Math.abs(a.z - b.z) >= LEVEL_CLEARANCE_MM) continue;
      if (
        !onJoinedPieces(layout, left, right) &&
        !bodiesTouch(layout, left, right, historyOf(left), historyOf(right))
      ) {
        continue;
      }
      if (Math.hypot(a.x - b.x, a.y - b.y) <= CRASH_DISTANCE_MM) {
        return [left, right];
      }
      if (crossingBodiesOverlap(layout, left, right)) {
        return [left, right];
      }
    }
  }
  return null;
}

function onJoinedPieces(layout: Layout, left: TrainState, right: TrainState): boolean {
  if (left.pieceId === right.pieceId) {
    return left.routeId === right.routeId || !onSeparateTrack(layout, left);
  }
  const reaches = (train: TrainState, pieceId: string, connectorId: string): boolean => {
    if (train.pieceId !== pieceId) return false;
    if (!onSeparateTrack(layout, train)) return true;
    const piece = layout.pieces.find((item) => item.id === pieceId)!;
    return routeAt(piece, connectorId)?.id === train.routeId;
  };
  return layout.connections.some(
    ({ aPieceId, aConnectorId, bPieceId, bConnectorId }) =>
      (reaches(left, aPieceId, aConnectorId) && reaches(right, bPieceId, bConnectorId)) ||
      (reaches(right, aPieceId, aConnectorId) && reaches(left, bPieceId, bConnectorId)),
  );
}

/** True when the other tracks of the piece a train is on do not meet its own. */
function onSeparateTrack(layout: Layout, train: TrainState): boolean {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  return Boolean(piece && hasSeparateTracks(geometryOf(piece)));
}

/**
 * True when any vehicles of two trains touch. Unlike `detectCrash`, trains that pass
 * close by on neighbouring tracks are clear of each other.
 */
export function bodiesTouch(
  layout: Layout,
  left: TrainState,
  right: TrainState,
  leftHistory?: PathHistory,
  rightHistory?: PathHistory,
): boolean {
  const rightBodies = consistBodies(layout, right, rightHistory);
  return consistBodies(layout, left, leftHistory).some((a) =>
    rightBodies.some(
      (b) => Math.abs(a.z - b.z) < LEVEL_CLEARANCE_MM && bodiesOverlap(a, b),
    ),
  );
}

/** True when both consists occupy the same level X-crossing and their bodies overlap. */
export function crossingBodiesOverlap(
  layout: Layout,
  left: TrainState,
  right: TrainState,
): boolean {
  const shared = sharedLevelCrossings(layout, left, right);
  if (shared.length === 0) return false;
  const leftBodies = consistBodies(layout, left);
  const rightBodies = consistBodies(layout, right);
  for (const a of leftBodies) {
    for (const b of rightBodies) {
      if (Math.abs(a.z - b.z) > SAME_HEIGHT_MM) continue;
      if (bodiesOverlap(a, b)) return true;
    }
  }
  return false;
}

function sharedLevelCrossings(
  layout: Layout,
  left: TrainState,
  right: TrainState,
): string[] {
  const leftIds = occupiedCrossings(layout, left);
  const rightIds = new Set(occupiedCrossings(layout, right));
  return leftIds.filter((id) => rightIds.has(id));
}

function occupiedCrossings(layout: Layout, train: TrainState): string[] {
  const ids = new Set<string>();
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (piece && geometryOf(piece).category === 'crossing') ids.add(piece.id);
  for (const pose of consistPoses(layout, train)) {
    for (const crossing of layout.pieces) {
      if (geometryOf(crossing).category !== 'crossing') continue;
      if (Math.abs(pose.z - crossing.z) > SAME_HEIGHT_MM) continue;
      const reach = Math.max(54, geometryOf(crossing).connectors[0] ? 60 : 54);
      if (Math.hypot(pose.x - crossing.x, pose.y - crossing.y) <= reach) {
        ids.add(crossing.id);
      }
    }
  }
  return [...ids];
}

function consistBodies(
  layout: Layout,
  train: TrainState,
  history?: PathHistory,
): { x: number; y: number; z: number; heading: number; lengthMm: number }[] {
  const poses = consistPoses(layout, train, history);
  return poses.map((pose, index) => ({
    x: pose.x,
    y: pose.y,
    z: pose.z,
    heading: pose.heading,
    lengthMm: train.cars[index]?.lengthMm ?? (pose.kind === 'engine' ? 78 : 62),
  }));
}

function bodiesOverlap(
  a: { x: number; y: number; heading: number; lengthMm: number },
  b: { x: number; y: number; heading: number; lengthMm: number },
): boolean {
  const axes = [
    { x: Math.cos(a.heading), y: Math.sin(a.heading) },
    { x: -Math.sin(a.heading), y: Math.cos(a.heading) },
    { x: Math.cos(b.heading), y: Math.sin(b.heading) },
    { x: -Math.sin(b.heading), y: Math.cos(b.heading) },
  ];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const axis of axes) {
    const dist = Math.abs(dx * axis.x + dy * axis.y);
    const ra = projectedRadius(a, axis);
    const rb = projectedRadius(b, axis);
    if (dist > ra + rb) return false;
  }
  return true;
}

function projectedRadius(
  body: { heading: number; lengthMm: number },
  axis: { x: number; y: number },
): number {
  const hx = Math.cos(body.heading);
  const hy = Math.sin(body.heading);
  const px = -hy;
  const py = hx;
  return (
    (body.lengthMm / 2) * Math.abs(hx * axis.x + hy * axis.y) +
    (CAR_WIDTH_MM / 2) * Math.abs(px * axis.x + py * axis.y)
  );
}

export function stepWreck(train: TrainState, dt: number): TrainState {
  if (train.motion !== 'derailing' && train.motion !== 'crashing') return train;
  const duration = train.motion === 'crashing' ? CRASH_SECONDS : DERAIL_SECONDS;
  const wreckT = Math.min(1, (train.wreckT ?? 0) + dt / duration);
  const origin = train.wreckOrigin ?? train.wreck ?? [];
  const wreck = origin.map((pose, index) => animatePose(pose, train, wreckT, index));
  return {
    ...train,
    wreckT,
    wreck,
    motion: wreckT >= 1 ? 'toppled' : train.motion,
  };
}

/** Mark the wrecked vehicles whose middle is over an open bridge, as they fall through. */
export function dropThroughGaps(
  layout: Layout,
  train: TrainState,
  isOpen?: OpenTest,
): TrainState {
  const { wreck } = train;
  if (!wreck) return train;
  const falls = fallsThrough(layout, wreck, isOpen);
  if (!wreck.some((pose, index) => falls[index] && !pose.fell)) return train;
  const mark = (poses: WreckPose[]): WreckPose[] =>
    poses.map((pose, index) => (falls[index] ? { ...pose, fell: true } : pose));
  return {
    ...train,
    wreck: mark(wreck),
    ...(train.wreckOrigin ? { wreckOrigin: mark(train.wreckOrigin) } : {}),
  };
}

export function wreckPoses(train: TrainState): WreckPose[] {
  return train.wreck ?? [];
}

export function rerailTrain(layout: Layout, train: TrainState): TrainState | null {
  const nearest = nearestTrack(layout, train);
  if (!nearest) return createTrainOnLayout(layout, train.cars, 0, 0);
  const restored: TrainState = {
    id: train.id,
    pieceId: nearest.pieceId,
    routeId: nearest.routeId,
    distanceMm: nearest.distanceMm,
    direction: train.direction,
    cars: train.cars,
    motion: 'running',
    wreckT: 0,
    knockX: 0,
    knockY: 0,
  };
  if (train.targetSpeedMmS !== undefined) restored.targetSpeedMmS = train.targetSpeedMmS;
  if (train.savedSpeedMmS !== undefined) restored.savedSpeedMmS = train.savedSpeedMmS;
  return keepParked(restored, train);
}

/** Put every train back on the track, spread out, keeping its own settings. */
export function rerailAll(layout: Layout, trains: TrainState[]): TrainState[] {
  const placed = createTrainsOnLayout(layout);
  return trains.map((train, index) => {
    const next = placed[index] ?? placed[0];
    if (!next) return train;
    const restored: TrainState = {
      ...next,
      id: train.id,
      cars: train.cars,
      direction: train.direction,
      motion: 'running',
    };
    const speed = train.speedMmS ?? next.speedMmS;
    const target = train.targetSpeedMmS ?? next.targetSpeedMmS;
    if (speed !== undefined) restored.speedMmS = speed;
    if (target !== undefined) restored.targetSpeedMmS = target;
    return keepParked(restored, train);
  });
}

/** A parked train put back on the track stands still there. */
function keepParked(restored: TrainState, before: TrainState): TrainState {
  if (before.parked) return { ...restored, parked: true, speedMmS: 0 };
  const next = { ...restored };
  delete next.parked;
  return next;
}

export function hitWreck(train: TrainState, x: number, y: number): boolean {
  if (
    train.motion !== 'toppled' &&
    train.motion !== 'derailing' &&
    train.motion !== 'crashing'
  ) {
    return false;
  }
  return (train.wreck ?? []).some((pose) => Math.hypot(pose.x - x, pose.y - y) < 36);
}

function fallbackPoses(
  layout: Layout,
  train: TrainState,
  history?: PathHistory,
): { kind: WreckPose['kind']; x: number; y: number; z: number; heading: number }[] {
  const poses = consistPoses(layout, train, history);
  if (poses.length > 0) return poses;
  const sample = history?.poseBehind(0);
  if (!sample) return [];
  return train.cars.map((car, index) => ({
    kind: car.kind,
    x: sample.x - Math.cos(sample.heading) * index * 68,
    y: sample.y - Math.sin(sample.heading) * index * 68,
    z: sample.z,
    heading: sample.heading,
  }));
}

function startWreck(
  pose: { kind: WreckPose['kind']; x: number; y: number; z: number; heading: number },
  heading: number,
  index: number,
  slideMm: number,
  yaw: number,
): WreckPose {
  return {
    kind: pose.kind,
    x: pose.x + Math.cos(heading) * slideMm * 0.15,
    y: pose.y + Math.sin(heading) * slideMm * 0.15,
    z: pose.z,
    heading: pose.heading,
    roll: 0,
    yaw: yaw * (index === 0 ? 0.2 : 1),
    sideOffsetMm: 0,
    squash: 1,
  };
}

function animatePose(
  pose: WreckPose,
  train: TrainState,
  t: number,
  index: number,
): WreckPose {
  const delay = Math.min(0.45, index * 0.12);
  const local = Math.max(0, Math.min(1, (t - delay) / (1 - delay || 1)));
  const tip = easeOut(local);
  const slide = (train.knockX ?? 0) * tip;
  const slideY = (train.knockY ?? 0) * tip;
  const jack = index === 0 ? 0.08 : (index % 2 === 0 ? 0.42 : -0.38) * tip;
  return {
    ...pose,
    x: pose.x + slide * 0.35,
    y: pose.y + slideY * 0.35,
    roll: tip * TOPPLED_ROLL_RAD,
    yaw: jack,
    sideOffsetMm: 14 * tip,
    squash: 1 - 0.42 * tip,
  };
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

function orientedLength(layout: Layout, train: TrainState): number {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece) return 0;
  return sampleCenterline(
    orientedRouteSegments(piece, findRoute(piece, train.routeId), false),
    8,
  ).reduce((sum, point, index, points) => {
    if (index === 0) return 0;
    const prev = points[index - 1]!;
    return sum + Math.hypot(point.x - prev.x, point.y - prev.y);
  }, 0);
}

function nearestTrack(
  layout: Layout,
  train: TrainState,
): { pieceId: string; routeId: string; distanceMm: number } | null {
  const origin = train.wreck?.[0] ?? poseOnTrain(layout, train);
  if (!origin) return null;
  let best: {
    pieceId: string;
    routeId: string;
    distanceMm: number;
    dist: number;
  } | null = null;
  for (const piece of layout.pieces) {
    for (const route of geometryOf(piece).routes) {
      const points = sampleCenterline(transformSegments(piece, route.segments), 6);
      let walked = 0;
      for (let i = 0; i < points.length; i += 1) {
        if (i > 0) {
          walked += Math.hypot(
            points[i]!.x - points[i - 1]!.x,
            points[i]!.y - points[i - 1]!.y,
          );
        }
        const dist = Math.hypot(points[i]!.x - origin.x, points[i]!.y - origin.y);
        if (!best || dist < best.dist) {
          best = {
            pieceId: piece.id,
            routeId: route.id,
            distanceMm: walked,
            dist,
          };
        }
      }
    }
  }
  return best;
}

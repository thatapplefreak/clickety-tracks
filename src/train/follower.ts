import { getPieceType } from '../catalog/catalog';
import { routeLength, sampleRoute } from '../geometry/paths';
import { chooseRoute, findRoute, nextHop, orientedRouteSegments } from '../layout/graph';
import type { Layout, TrainCar, TrainState } from '../layout/types';

export interface ConsistPose {
  kind: TrainCar['kind'];
  x: number;
  y: number;
  heading: number;
}

const DEFAULT_CARS: TrainCar[] = [
  { kind: 'engine', lengthMm: 78 },
  { kind: 'car', lengthMm: 62 },
  { kind: 'car', lengthMm: 62 },
];

/**
 * `distanceMm` is always measured along the stored route from `from` → `to`.
 * `direction` +1 increases that distance; −1 decreases it.
 */
export function createTrainOnLayout(layout: Layout): TrainState | null {
  const piece = layout.pieces[0];
  if (!piece) return null;
  const type = getPieceType(piece.typeId);
  const startConnector = type.connectors[0];
  if (!startConnector) return null;
  const chosen = chooseRoute(piece, startConnector.id);
  if (!chosen) return null;
  const length = routeLength(orientedRouteSegments(piece, chosen.route, false));
  return {
    pieceId: piece.id,
    routeId: chosen.route.id,
    distanceMm: chosen.reversed ? length : 0,
    direction: chosen.reversed ? -1 : 1,
    cars: DEFAULT_CARS,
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

function stepBack(layout: Layout, train: TrainState, backMm: number): TrainState {
  return advanceTrain(
    layout,
    { ...train, direction: train.direction > 0 ? -1 : 1 },
    backMm,
  );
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
  return {
    kind: 'engine',
    x: sample.position.x,
    y: sample.position.y,
    heading: train.direction > 0 ? sample.heading : sample.heading + Math.PI,
  };
}

export function consistPoses(layout: Layout, train: TrainState): ConsistPose[] {
  const poses: ConsistPose[] = [];
  let back = 0;
  for (const car of train.cars) {
    const behind = stepBack(layout, train, back + car.lengthMm / 2);
    // stepBack flips direction to walk the path; keep the consist facing forward.
    const pose = poseOnTrain(layout, { ...behind, direction: train.direction });
    if (pose) poses.push({ ...pose, kind: car.kind });
    back += car.lengthMm + 6;
  }
  return poses;
}

export function ensureTrain(layout: Layout): Layout {
  if (layout.train && layout.pieces.some((piece) => piece.id === layout.train?.pieceId)) {
    return layout;
  }
  return { ...layout, train: createTrainOnLayout(layout) };
}

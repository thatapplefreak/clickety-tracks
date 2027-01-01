// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { SNAP_DISTANCE_MM, SNAP_HEADING_RAD } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import type { ConnectorDef } from '../catalog/types';
import {
  localPoint,
  worldConnector,
  worldConnectors,
  type WorldConnector,
} from '../geometry/pose';
import { angleDelta, distance, rotate, vec, wrapAngle } from '../geometry/vec';
import { connectorKey, gendersMate, occupiedConnectors } from './connections';
import { gradeSeparated } from './elevation';
import { runsThroughWood } from './underpass';
import type { Connection, PlacedPiece } from './types';

/** Rounding allowance when checking that track is not below the table. */
const TABLE_EPSILON_MM = 1e-6;

export interface SnapCandidate {
  movingConnectorId: string;
  target: WorldConnector;
  pose: Pick<PlacedPiece, 'x' | 'y' | 'z' | 'rotation' | 'pitch'>;
  score: number;
}

function localConnectorAfterFlip(
  connector: ConnectorDef,
  flipped: boolean,
): ConnectorDef {
  if (!flipped) return connector;
  return {
    ...connector,
    y: -connector.y,
    heading: -connector.heading,
  };
}

export function poseToMate(
  moving: PlacedPiece,
  movingConnector: ConnectorDef,
  target: WorldConnector,
): Pick<PlacedPiece, 'x' | 'y' | 'z' | 'rotation' | 'pitch'> {
  const local = localConnectorAfterFlip(movingConnector, moving.flipped);
  const rotation = wrapAngle(target.heading + Math.PI - local.heading);
  const rotated = rotate(vec(local.x, local.y), rotation);
  const rise = moving.geometry.riseMm ?? 0;
  const localZ =
    moving.flipped && rise > 0
      ? rise - (movingConnector.z ?? 0)
      : (movingConnector.z ?? 0);
  return {
    x: target.position.x - rotated.x,
    y: target.position.y - rotated.y,
    z: target.z - localZ,
    rotation,
    // Connector z already stores the rise. Piece pitch stays as placed.
    pitch: moving.pitch,
  };
}

/** True when the foot of a piece would be under the table, as for a hill on flat track. */
export function sinksBelowTable(piece: PlacedPiece): boolean {
  return piece.z < -TABLE_EPSILON_MM;
}

export function findSnap(
  moving: PlacedPiece,
  placed: PlacedPiece[],
  connections: Connection[],
): SnapCandidate | null {
  const movingType = geometryOf(moving);
  const occupied = occupiedConnectors(connections);
  const targets = placed
    .filter((piece) => piece.id !== moving.id)
    .flatMap((piece) => worldConnectors(piece, geometryOf(piece)))
    .filter(
      (connector) =>
        !occupied.has(connectorKey(connector.pieceId, connector.connectorId)),
    );

  let best: SnapCandidate | null = null;

  for (const movingDef of movingType.connectors) {
    const movingWorld = worldConnector(moving, movingDef);
    if (occupied.has(connectorKey(moving.id, movingDef.id))) continue;

    for (const target of targets) {
      if (!gendersMate(movingWorld, target)) continue;
      const dist = distance(movingWorld.position, target.position);
      if (dist > SNAP_DISTANCE_MM) continue;
      const headingError = Math.abs(
        Math.abs(angleDelta(movingWorld.heading, target.heading)) - Math.PI,
      );
      if (headingError > SNAP_HEADING_RAD) continue;

      const pose = poseToMate(moving, movingDef, target);
      if (sinksBelowTable({ ...moving, ...pose })) continue;
      const score = dist + headingError * 20 + Math.abs(movingWorld.z - target.z);
      if (!best || score < best.score) {
        best = {
          movingConnectorId: movingDef.id,
          target,
          pose,
          score,
        };
      }
    }
  }

  return best;
}

export function applySnap(moving: PlacedPiece, snap: SnapCandidate): PlacedPiece {
  return {
    ...moving,
    x: snap.pose.x,
    y: snap.pose.y,
    z: snap.pose.z,
    rotation: snap.pose.rotation,
    pitch: snap.pose.pitch,
  };
}

/** Warn when the snapped piece body sits on another piece that is not joined to it. */
export function overlapWarning(
  moving: PlacedPiece,
  placed: PlacedPiece[],
): string | null {
  const movingEnds = worldConnectors(moving, geometryOf(moving));
  const movingPts = bodyPoints(moving);
  for (const other of placed) {
    if (other.id === moving.id) continue;
    const otherEnds = worldConnectors(other, geometryOf(other));
    const joined = movingEnds.some((a) =>
      otherEnds.some(
        (b) =>
          a.gender !== b.gender &&
          Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) < 4,
      ),
    );
    if (joined) continue;
    const otherPts = bodyPoints(other);
    const level = !gradeSeparated(moving, other);
    const hits =
      runsThroughWood(moving, other) ||
      (level &&
        movingPts.some((a) =>
          otherPts.some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 28),
        ));
    if (hits) return `Overlaps ${other.geometry.name}`;
  }
  return null;
}

function bodyPoints(piece: PlacedPiece): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (const route of geometryOf(piece).routes) {
    const segs = route.segments;
    for (const segment of segs) {
      if (segment.kind === 'line') {
        points.push(
          localPoint(piece, { x: segment.x1, y: segment.y1 }),
          localPoint(piece, { x: segment.x2, y: segment.y2 }),
        );
      } else {
        points.push(localPoint(piece, { x: segment.cx, y: segment.cy }));
      }
    }
  }
  return points;
}

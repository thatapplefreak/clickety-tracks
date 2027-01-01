import { SNAP_DISTANCE_MM, SNAP_HEADING_RAD } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import type { ConnectorDef } from '../catalog/types';
import { worldConnector, worldConnectors, type WorldConnector } from '../geometry/pose';
import { angleDelta, distance, rotate, vec, wrapAngle } from '../geometry/vec';
import { connectorKey, gendersMate, occupiedConnectors } from './connections';
import type { Connection, PlacedPiece } from './types';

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
  return {
    x: target.position.x - rotated.x,
    y: target.position.y - rotated.y,
    z: target.z - (local.z ?? 0),
    rotation,
    // A flat piece keeps its own pitch. Only a ramp carries a slope.
    pitch: moving.pitch,
  };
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

      const score = dist + headingError * 20 + Math.abs(movingWorld.z - target.z);
      if (!best || score < best.score) {
        best = {
          movingConnectorId: movingDef.id,
          target,
          pose: poseToMate(moving, movingDef, target),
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

/** Warn when the snapped piece would sit on top of another piece body. */
export function overlapWarning(
  moving: PlacedPiece,
  placed: PlacedPiece[],
): string | null {
  const movingEnds = worldConnectors(moving, geometryOf(moving));
  for (const other of placed) {
    if (other.id === moving.id) continue;
    if (Math.abs(moving.z - other.z) >= 8) continue;
    const otherEnds = worldConnectors(other, geometryOf(other));
    const nearBody =
      Math.hypot(moving.x - other.x, moving.y - other.y) < 36 ||
      movingEnds.some((a) =>
        otherEnds.some(
          (b) =>
            Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) < 18,
        ),
      );
    const joined = movingEnds.some((a) =>
      otherEnds.some(
        (b) =>
          a.gender !== b.gender &&
          Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) < 4,
      ),
    );
    if (nearBody && !joined) return `Overlaps ${other.geometry.name}`;
  }
  return null;
}

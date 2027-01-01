import { getPieceType } from '../catalog/catalog';
import { SNAP_DISTANCE_MM, SNAP_HEADING_RAD } from '../catalog/dimensions';
import type { ConnectorDef } from '../catalog/types';
import { worldConnector, worldConnectors, type WorldConnector } from '../geometry/pose';
import { angleDelta, distance, rotate, vec, wrapAngle } from '../geometry/vec';
import { connectorKey, gendersMate, occupiedConnectors } from './connections';
import type { Connection, PlacedPiece } from './types';

export interface SnapCandidate {
  movingConnectorId: string;
  target: WorldConnector;
  pose: Pick<PlacedPiece, 'x' | 'y' | 'rotation'>;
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

/**
 * Pose that mates `moving` connector onto `target`.
 * Headings must be opposite and genders must differ.
 */
export function poseToMate(
  moving: PlacedPiece,
  movingConnector: ConnectorDef,
  target: WorldConnector,
): Pick<PlacedPiece, 'x' | 'y' | 'rotation'> {
  const local = localConnectorAfterFlip(movingConnector, moving.flipped);
  const rotation = wrapAngle(target.heading + Math.PI - local.heading);
  const rotated = rotate(vec(local.x, local.y), rotation);
  return {
    x: target.position.x - rotated.x,
    y: target.position.y - rotated.y,
    rotation,
  };
}

export function findSnap(
  moving: PlacedPiece,
  placed: PlacedPiece[],
  connections: Connection[],
): SnapCandidate | null {
  const movingType = getPieceType(moving.typeId);
  const occupied = occupiedConnectors(connections);
  const targets = placed
    .filter((piece) => piece.id !== moving.id)
    .flatMap((piece) => worldConnectors(piece, getPieceType(piece.typeId)))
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

      const score = dist + headingError * 20;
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
    rotation: snap.pose.rotation,
  };
}

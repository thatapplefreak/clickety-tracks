import type { ConnectorDef, PathSeg, PieceType } from '../catalog/types';
import type { PlacedPiece } from '../layout/types';
import { add, rotate, vec, wrapAngle, type Vec2 } from './vec';

export interface WorldConnector {
  pieceId: string;
  connectorId: string;
  gender: ConnectorDef['gender'];
  position: Vec2;
  z: number;
  heading: number;
  pitch: number;
}

export function localPoint(piece: PlacedPiece, point: Vec2): Vec2 {
  const mirrored = piece.flipped ? vec(point.x, -point.y) : point;
  return add(rotate(mirrored, piece.rotation), vec(piece.x, piece.y));
}

export function worldZ(piece: PlacedPiece, localZ: number, localX = 0): number {
  // Pitch raises the far end. Connector local z already includes ramp rise, so
  // pitch is applied only when the piece itself is pitched and local z is flat.
  const pitched = localZ === 0 ? localX * Math.sin(piece.pitch) : 0;
  return piece.z + localZ + pitched;
}

export function localHeading(piece: PlacedPiece, heading: number): number {
  const mirrored = piece.flipped ? -heading : heading;
  return wrapAngle(mirrored + piece.rotation);
}

export function worldConnector(
  piece: PlacedPiece,
  connector: ConnectorDef,
): WorldConnector {
  const rise = piece.geometry?.riseMm ?? 0;
  const localZ =
    piece.flipped && rise > 0 ? rise - (connector.z ?? 0) : (connector.z ?? 0);
  return {
    pieceId: piece.id,
    connectorId: connector.id,
    gender: connector.gender,
    position: localPoint(piece, vec(connector.x, connector.y)),
    z: worldZ(piece, localZ, connector.x),
    heading: localHeading(piece, connector.heading),
    pitch: connector.pitch ?? 0,
  };
}

export function worldConnectors(
  piece: PlacedPiece,
  type: PieceType | { connectors: ConnectorDef[] },
): WorldConnector[] {
  return type.connectors.map((connector) => worldConnector(piece, connector));
}

export function transformSegments(piece: PlacedPiece, segments: PathSeg[]): PathSeg[] {
  return segments.map((segment) => {
    if (segment.kind === 'line') {
      const a = localPoint(piece, vec(segment.x1, segment.y1));
      const b = localPoint(piece, vec(segment.x2, segment.y2));
      return { kind: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    }
    const center = localPoint(piece, vec(segment.cx, segment.cy));
    const start = piece.flipped ? -segment.startAngle : segment.startAngle;
    const sweep = piece.flipped ? -segment.sweep : segment.sweep;
    return {
      kind: 'arc',
      cx: center.x,
      cy: center.y,
      radius: segment.radius,
      startAngle: start + piece.rotation,
      sweep,
    };
  });
}

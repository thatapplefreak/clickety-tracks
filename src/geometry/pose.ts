// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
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

/** A point of the layout in the piece's own frame. */
export function toLocalPoint(piece: PlacedPiece, point: Vec2): Vec2 {
  const turned = rotate(vec(point.x - piece.x, point.y - piece.y), -piece.rotation);
  return piece.flipped ? vec(turned.x, -turned.y) : turned;
}

export function worldZ(piece: PlacedPiece, localZ: number, localX = 0): number {
  return piece.z + localZ + localX * Math.sin(piece.pitch);
}

export function localHeading(piece: PlacedPiece, heading: number): number {
  const mirrored = piece.flipped ? -heading : heading;
  return wrapAngle(mirrored + piece.rotation);
}

/** Height of an end above the piece's own `z`. A flip swaps a ramp's ends. */
export function connectorLift(piece: PlacedPiece, connector: ConnectorDef): number {
  const rise = piece.geometry?.riseMm ?? 0;
  const z = connector.z ?? 0;
  return piece.flipped && rise > 0 ? rise - z : z;
}

export function worldConnector(
  piece: PlacedPiece,
  connector: ConnectorDef,
): WorldConnector {
  const localZ = connectorLift(piece, connector);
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

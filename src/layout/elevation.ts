import { geometryOf } from '../catalog/geometry';
import { worldConnectors } from '../geometry/pose';
import type { Layout, PlacedPiece } from './types';

const SUPPORT_RADIUS_MM = 48;
const TABLE_HEIGHT_MM = 8;

export function pieceHeightMm(piece: PlacedPiece): number {
  const ends = worldConnectors(piece, geometryOf(piece));
  if (ends.length === 0) return piece.z;
  return ends.reduce((sum, connector) => sum + connector.z, 0) / ends.length;
}

export function isElevated(piece: PlacedPiece): boolean {
  return pieceHeightMm(piece) > TABLE_HEIGHT_MM;
}

export function gradeSeparated(a: PlacedPiece, b: PlacedPiece): boolean {
  return Math.abs(pieceHeightMm(a) - pieceHeightMm(b)) >= TABLE_HEIGHT_MM;
}

export function supportingRisers(layout: Layout, piece: PlacedPiece): PlacedPiece[] {
  if (!isElevated(piece)) return [];
  const height = pieceHeightMm(piece);
  return layout.pieces.filter((other) => {
    if (other.id === piece.id) return false;
    if (geometryOf(other).category !== 'riser') return false;
    if (Math.abs(pieceHeightMm(other) - height) > 8) return false;
    return Math.hypot(other.x - piece.x, other.y - piece.y) <= SUPPORT_RADIUS_MM + 80;
  });
}

export function isSupported(layout: Layout, piece: PlacedPiece): boolean {
  if (!isElevated(piece)) return true;
  const category = geometryOf(piece).category;
  if (category === 'riser' || category === 'bridge' || category === 'ramp') return true;
  return supportingRisers(layout, piece).length > 0;
}

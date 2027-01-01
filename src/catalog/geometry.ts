import { getPieceType } from './catalog';
import type { PieceType } from './types';
import type { PieceGeometry, PlacedPiece } from '../layout/types';

export const CATALOG_REVISION = '40mm-wooden-2027-01-d';

export function snapshotGeometry(type: PieceType): PieceGeometry {
  const geometry: PieceGeometry = {
    typeId: type.id,
    name: type.name,
    category: type.category,
    connectors: type.connectors.map((connector) => ({ ...connector })),
    routes: type.routes.map((route) => ({
      ...route,
      segments: route.segments.map((segment) => ({ ...segment })),
    })),
    switchable: type.switchable,
  };
  if (type.defaultSwitch) geometry.defaultSwitch = type.defaultSwitch;
  if (type.riseMm !== undefined) geometry.riseMm = type.riseMm;
  if (type.peakMm !== undefined) geometry.peakMm = type.peakMm;
  return geometry;
}

export function geometryFromTypeId(typeId: string): PieceGeometry {
  return snapshotGeometry(getPieceType(typeId));
}

/** Prefer the frozen snapshot stored on the piece. */
export function geometryOf(piece: PlacedPiece): PieceGeometry {
  return piece.geometry ?? geometryFromTypeId(piece.typeId);
}

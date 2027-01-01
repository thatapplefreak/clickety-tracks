// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { getPieceType, tryGetPieceType } from './catalog';
import type { PieceType, Underpass } from './types';
import type { PieceGeometry, PlacedPiece } from '../layout/types';

export const CATALOG_REVISION = '40mm-wooden-2027-01-e';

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
  if (type.steepJoint) geometry.steepJoint = true;
  if (type.underpass !== undefined) {
    geometry.underpass = type.underpass && { ...type.underpass };
  }
  return geometry;
}

export function geometryFromTypeId(typeId: string): PieceGeometry {
  return snapshotGeometry(getPieceType(typeId));
}

/** Prefer the frozen snapshot stored on the piece. */
export function geometryOf(piece: PlacedPiece): PieceGeometry {
  return piece.geometry ?? geometryFromTypeId(piece.typeId);
}

/**
 * Opening in a piece's solid foot, null when it has none, or undefined when the piece is
 * open underneath. Layouts saved before openings were stored use the catalog's.
 */
export function underpassOf(piece: PlacedPiece): Underpass | null | undefined {
  const { underpass } = geometryOf(piece);
  return underpass === undefined ? tryGetPieceType(piece.typeId)?.underpass : underpass;
}

/** True for a Y switch, whose states are left and right instead of main and diverge. */
export function isYSwitch(typeId: string): boolean {
  return typeId === 'switch_y' || typeId === 'switch_y_sockets';
}

// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryFromTypeId, geometryOf } from '../catalog/geometry';
import { getPieceType } from '../catalog/catalog';
import { newId } from './ids';
import type { PlacedPiece } from './types';

export function makePlacedPiece(
  typeId: string,
  pose: Partial<PlacedPiece> & Pick<PlacedPiece, 'x' | 'y'> = { x: 0, y: 0 },
): PlacedPiece {
  const type = getPieceType(typeId);
  const piece: PlacedPiece = {
    id: pose.id ?? newId('p'),
    typeId,
    x: pose.x,
    y: pose.y,
    z: pose.z ?? 0,
    rotation: pose.rotation ?? 0,
    pitch: pose.pitch ?? 0,
    flipped: pose.flipped ?? false,
    geometry: pose.geometry ?? geometryFromTypeId(typeId),
  };
  if (pose.productId) piece.productId = pose.productId;
  const state = pose.switchState ?? type.defaultSwitch;
  if (state) piece.switchState = state;
  return piece;
}

export function pieceConnectors(piece: PlacedPiece) {
  return geometryOf(piece).connectors;
}

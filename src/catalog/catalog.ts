import { buildPieceTypes } from './build';
import type { Catalog, PieceType } from './types';

/**
 * Data-driven catalog of generic 40 mm wooden track types.
 * Branded SKUs can be added later through `brandMappings` without changing
 * geometry or the editor.
 */
export const CATALOG: Catalog = {
  version: 1,
  trackFamily: '40mm-wooden',
  pieceTypes: buildPieceTypes(),
  brandMappings: [],
};

const byId = new Map(CATALOG.pieceTypes.map((piece) => [piece.id, piece]));

export function getPieceType(typeId: string): PieceType {
  const piece = byId.get(typeId);
  if (!piece) {
    throw new Error(`Unknown piece type: ${typeId}`);
  }
  return piece;
}

export function tryGetPieceType(typeId: string): PieceType | undefined {
  return byId.get(typeId);
}

export function listPieceTypes(): PieceType[] {
  return CATALOG.pieceTypes;
}

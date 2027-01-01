import { makePlacedPiece } from '../src/layout/piece';
import type { PlacedPiece } from '../src/layout/types';

export function piece(
  partial: Partial<PlacedPiece> & Pick<PlacedPiece, 'id' | 'typeId'>,
): PlacedPiece {
  return makePlacedPiece(partial.typeId, {
    x: partial.x ?? 0,
    y: partial.y ?? 0,
    ...partial,
  });
}

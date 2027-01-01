import { makePlacedPiece } from '../layout/piece';
import { applySnap, findSnap, overlapWarning } from '../layout/snap';
import type { Layout, PlacedPiece } from '../layout/types';

export function ghostPose(
  layout: Layout,
  typeId: string,
  world: { x: number; y: number },
  previous: PlacedPiece | null,
): { ghost: PlacedPiece; snapOk: boolean; overlap: string | null } {
  const moving = makePlacedPiece(typeId, {
    id: 'ghost',
    x: world.x,
    y: world.y,
    rotation: previous?.rotation ?? 0,
    flipped: previous?.flipped ?? false,
  });
  const snap = findSnap(moving, layout.pieces, layout.connections);
  const ghost = snap ? applySnap(moving, snap) : moving;
  return {
    ghost,
    snapOk: Boolean(snap),
    overlap: overlapWarning(ghost, layout.pieces),
  };
}

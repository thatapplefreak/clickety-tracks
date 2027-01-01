import { restsOnRiser } from '../layout/elevation';
import { applySnap, findSnap } from '../layout/snap';
import type { Layout, PlacedPiece } from '../layout/types';

/**
 * Move a dragged piece and resnap it without treating its own joints as occupied.
 * A piece that snaps to nothing drops to the table unless a riser is under it.
 * `startZ` is its height when the drag began, so the result does not depend on
 * what the pointer passed over on the way.
 */
export function dragPiece(
  layout: Layout,
  pieceId: string,
  x: number,
  y: number,
  startZ?: number,
): PlacedPiece[] {
  const current = layout.pieces.find((piece) => piece.id === pieceId);
  if (!current) return layout.pieces;
  const moving = { ...current, x, y, z: startZ ?? current.z };
  const others = layout.pieces.filter((piece) => piece.id !== pieceId);
  const openConnections = layout.connections.filter(
    (connection) => connection.aPieceId !== pieceId && connection.bPieceId !== pieceId,
  );
  const snap = findSnap(moving, others, openConnections);
  const moved = snap
    ? applySnap(moving, snap)
    : { ...moving, z: restsOnRiser(moving, others) ? moving.z : 0 };
  return layout.pieces.map((piece) => (piece.id === pieceId ? moved : piece));
}

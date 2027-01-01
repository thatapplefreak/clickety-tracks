import { applySnap, findSnap } from '../layout/snap';
import type { Layout, PlacedPiece } from '../layout/types';

/** Move a dragged piece and resnap it without treating its own joints as occupied. */
export function dragPiece(
  layout: Layout,
  pieceId: string,
  x: number,
  y: number,
): PlacedPiece[] {
  const pieces = layout.pieces.map((piece) =>
    piece.id === pieceId ? { ...piece, x, y } : piece,
  );
  const moving = pieces.find((piece) => piece.id === pieceId);
  if (!moving) return layout.pieces;
  const others = pieces.filter((piece) => piece.id !== moving.id);
  const openConnections = layout.connections.filter(
    (connection) =>
      connection.aPieceId !== moving.id && connection.bPieceId !== moving.id,
  );
  const snap = findSnap(moving, others, openConnections);
  return snap
    ? pieces.map((piece) => (piece.id === moving.id ? applySnap(moving, snap) : piece))
    : pieces;
}

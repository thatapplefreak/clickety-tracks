// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { restsOnRiser } from '../layout/elevation';
import { syncAttachedObjects } from '../layout/objects';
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
  return movePiece(layout, pieceId, x, y, startZ, (moving, others) =>
    restsOnRiser(moving, others) ? moving.z : 0,
  );
}

/**
 * `dragPiece` for a drag still in progress in 3D: a piece that snaps to nothing stays
 * at `startZ`, in the plane the pointer moves in. Call `dragPiece` on release.
 */
export function carryPiece(
  layout: Layout,
  pieceId: string,
  x: number,
  y: number,
  startZ: number,
): PlacedPiece[] {
  return movePiece(layout, pieceId, x, y, startZ, () => startZ);
}

/** The layout during a drag or twist of one piece, with what is attached to it. */
export function withMovedPiece(
  layout: Layout,
  pieceId: string,
  pieces: PlacedPiece[],
): Layout {
  return syncAttachedObjects({ ...layout, pieces }, pieceId);
}

function movePiece(
  layout: Layout,
  pieceId: string,
  x: number,
  y: number,
  startZ: number | undefined,
  looseZ: (moving: PlacedPiece, others: PlacedPiece[]) => number,
): PlacedPiece[] {
  const current = layout.pieces.find((piece) => piece.id === pieceId);
  if (!current) return layout.pieces;
  const moving = { ...current, x, y, z: startZ ?? current.z };
  const others = layout.pieces.filter((piece) => piece.id !== pieceId);
  const openConnections = layout.connections.filter(
    (connection) => connection.aPieceId !== pieceId && connection.bPieceId !== pieceId,
  );
  const snap = findSnap(moving, others, openConnections);
  const moved = snap ? applySnap(moving, snap) : { ...moving, z: looseZ(moving, others) };
  return layout.pieces.map((piece) => (piece.id === pieceId ? moved : piece));
}

// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { deletePieces, duplicatePieces } from '../commands/workspace';
import type { PlacedPiece } from '../layout/types';
import type { EditorRuntime } from './runtime';

/** Every piece of track that is selected, in the order it was picked. */
export function selectedPieces(app: EditorRuntime): PlacedPiece[] {
  const { pieces } = app.layout();
  return app.selectedIds.flatMap((id) => pieces.find((piece) => piece.id === id) ?? []);
}

/** Add a piece to the selection, or take it out. A selected object is let go. */
export function togglePieceSelected(app: EditorRuntime, pieceId: string): void {
  const ids = selectedPieces(app).map((piece) => piece.id);
  app.selectedIds = ids.includes(pieceId)
    ? ids.filter((id) => id !== pieceId)
    : [...ids, pieceId];
  app.drawUi();
}

/** Remove the selected track as one undo step. False when no track is selected. */
export function deleteSelectedPieces(app: EditorRuntime): boolean {
  const ids = selectedPieces(app).map((piece) => piece.id);
  if (ids.length === 0) return false;
  const next = deletePieces(app.workspace, ids);
  app.pushUndo();
  void app.commit(next);
  return true;
}

/** Copy the selected track as one undo step, and select the copies. */
export function duplicateSelectedPieces(app: EditorRuntime): boolean {
  const ids = selectedPieces(app).map((piece) => piece.id);
  if (ids.length === 0) return false;
  const { document, copyIds } = duplicatePieces(app.workspace, ids);
  app.pushUndo();
  app.selectedIds = copyIds;
  void app.commit(document);
  return true;
}

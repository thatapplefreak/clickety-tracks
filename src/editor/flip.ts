// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { CommandError, flipRamp, updatePiece } from '../commands/workspace';
import { activeLayout } from '../layout/document';
import type { WorkspaceDocument } from '../layout/types';
import type { EditorHistory } from '../ui/history';

/**
 * Flip a piece and record the undo step. Throws `CommandError` before touching the
 * history when the flip is refused, so undo and redo stay as they were.
 */
export function flipPiece(
  doc: WorkspaceDocument,
  history: EditorHistory,
  pieceId: string,
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const piece = layout.pieces.find((item) => item.id === pieceId);
  if (!piece) throw new CommandError('Piece not found');
  const next =
    piece.geometry.category === 'ramp'
      ? flipRamp(doc, pieceId)
      : updatePiece(doc, pieceId, { flipped: !piece.flipped });
  history.pushLayout(layout);
  return next;
}

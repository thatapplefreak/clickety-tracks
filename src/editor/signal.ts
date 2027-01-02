// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { toggleSignal } from '../commands/signal';
import { isSignal } from '../layout/signal';
import type { EditorRuntime } from './runtime';

/** Turn a Stop & Go signal, with an undo. False when the piece is not one. */
export function toggleSignalAt(
  app: Pick<EditorRuntime, 'layout' | 'workspace' | 'pushUndo' | 'commit'>,
  pieceId: string | null,
): boolean {
  const piece = app.layout().pieces.find((item) => item.id === pieceId);
  if (!piece || !isSignal(piece)) return false;
  app.pushUndo();
  void app.commit(toggleSignal(app.workspace, piece.id));
  return true;
}

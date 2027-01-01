// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { toggleBridge } from '../commands/bridge';
import { liftSpan } from '../layout/lifting';
import type { EditorRuntime } from './runtime';

/** Raise or lower a lifting bridge, with an undo. False when the piece is not one. */
export function toggleBridgeAt(
  app: Pick<EditorRuntime, 'layout' | 'workspace' | 'pushUndo' | 'commit'>,
  pieceId: string | null,
): boolean {
  const piece = app.layout().pieces.find((item) => item.id === pieceId);
  if (!piece || !liftSpan(piece)) return false;
  app.pushUndo();
  void app.commit(toggleBridge(app.workspace, piece.id));
  return true;
}

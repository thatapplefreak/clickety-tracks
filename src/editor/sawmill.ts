// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { isSawmill } from '../layout/sawmill';
import { toggleBridgeAt } from './bridge';
import { toggleSignalAt } from './signal';
import type { EditorRuntime } from './runtime';

const IN_THE_WAY =
  'A train is in the way. The dumper tips when it is empty, or when one car stands still in it.';

/** Tip a log into a sawmill. False when the piece is not one. */
export function runSawmillAt(
  app: Pick<EditorRuntime, 'layout' | 'startSawmill' | 'ui'>,
  pieceId: string | null,
): boolean {
  const piece = app.layout().pieces.find((item) => item.id === pieceId);
  if (!piece || !isSawmill(piece)) return false;
  if (app.startSawmill(piece.id) === 'busy') app.ui.toast.show(IN_THE_WAY, 'warn');
  return true;
}

/** Work the moving part of a piece: a lifting bridge, a signal, or a sawmill. False for others. */
export function workPieceAt(app: EditorRuntime, pieceId: string | null): boolean {
  return (
    toggleBridgeAt(app, pieceId) ||
    toggleSignalAt(app, pieceId) ||
    runSawmillAt(app, pieceId)
  );
}

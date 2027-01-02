// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { activeLayout, replaceActiveLayout } from '../layout/document';
import { isSignal, isSignalStop, type SignalState } from '../layout/signal';
import type { WorkspaceDocument } from '../layout/types';
import { CommandError } from './workspace';

/** Set a Stop & Go signal. One at go is stored as it was before signals moved. */
export function setSignal(
  doc: WorkspaceDocument,
  pieceId: string,
  state: SignalState,
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const piece = layout.pieces.find((item) => item.id === pieceId);
  if (!piece || !isSignal(piece))
    throw new CommandError('Piece is not a Stop & Go signal');
  const { raised: _before, ...rest } = piece;
  const next = state === 'stop' ? { ...rest, raised: true } : rest;
  return replaceActiveLayout(doc, {
    ...layout,
    revision: layout.revision + 1,
    pieces: layout.pieces.map((item) => (item.id === pieceId ? next : item)),
  });
}

export function toggleSignal(doc: WorkspaceDocument, pieceId: string): WorkspaceDocument {
  const piece = activeLayout(doc).pieces.find((item) => item.id === pieceId);
  return setSignal(doc, pieceId, piece && isSignalStop(piece) ? 'go' : 'stop');
}

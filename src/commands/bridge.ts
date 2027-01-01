// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { activeLayout, replaceActiveLayout } from '../layout/document';
import { isRaised, liftSpan } from '../layout/lifting';
import type { WorkspaceDocument } from '../layout/types';
import { CommandError } from './workspace';

/** Raise or lower a lifting bridge. A lowered one is stored as it was before bridges moved. */
export function setBridgeRaised(
  doc: WorkspaceDocument,
  pieceId: string,
  raised: boolean,
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const piece = layout.pieces.find((item) => item.id === pieceId);
  if (!piece || !liftSpan(piece)) throw new CommandError('Piece is not a lifting bridge');
  const { raised: _before, ...rest } = piece;
  const next = raised ? { ...rest, raised } : rest;
  return replaceActiveLayout(doc, {
    ...layout,
    revision: layout.revision + 1,
    pieces: layout.pieces.map((item) => (item.id === pieceId ? next : item)),
  });
}

export function toggleBridge(doc: WorkspaceDocument, pieceId: string): WorkspaceDocument {
  const piece = activeLayout(doc).pieces.find((item) => item.id === pieceId);
  return setBridgeRaised(doc, pieceId, !(piece && isRaised(piece)));
}

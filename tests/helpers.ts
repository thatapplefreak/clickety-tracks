import { rebuildConnections } from '../src/layout/connections';
import { createWorkspace, emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../src/layout/types';

export function piece(
  partial: Partial<PlacedPiece> & Pick<PlacedPiece, 'id' | 'typeId'>,
): PlacedPiece {
  return makePlacedPiece(partial.typeId, {
    x: partial.x ?? 0,
    y: partial.y ?? 0,
    ...partial,
  });
}

export function layoutOf(pieces: PlacedPiece[], name = 'Test'): Layout {
  return {
    ...emptyLayout(name),
    pieces,
    connections: rebuildConnections(pieces),
  };
}

export function workspaceOf(pieces: PlacedPiece[], name = 'Test'): WorkspaceDocument {
  return createWorkspace(layoutOf(pieces, name));
}

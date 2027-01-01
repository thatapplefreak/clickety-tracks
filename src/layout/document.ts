import { tryGetPieceType } from '../catalog/catalog';
import { defaultCollection, emptyCollection } from './collection';
import { rebuildConnections } from './connections';
import { newId } from './ids';
import type { Collection, Layout, WorkspaceDocument } from './types';

export function emptyLayout(name = 'Untitled layout'): Layout {
  return {
    id: newId('layout'),
    name,
    pieces: [],
    connections: [],
    train: null,
  };
}

export function createWorkspace(
  layout: Layout = emptyLayout(),
  collection: Collection = defaultCollection(),
): WorkspaceDocument {
  return {
    format: 'train-table-builder',
    version: 1,
    catalogVersion: 1,
    collection,
    layout: { ...layout, connections: rebuildConnections(layout.pieces) },
  };
}

export function parseWorkspace(raw: unknown): WorkspaceDocument {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Workspace JSON must be an object');
  }
  const doc = raw as Partial<WorkspaceDocument>;
  if (doc.format !== 'train-table-builder' || doc.version !== 1) {
    throw new Error('Unsupported workspace format');
  }
  if (!doc.layout || !Array.isArray(doc.layout.pieces)) {
    throw new Error('Workspace is missing a layout');
  }
  for (const piece of doc.layout.pieces) {
    if (!tryGetPieceType(piece.typeId)) {
      throw new Error(`Unknown piece type in layout: ${piece.typeId}`);
    }
  }
  const collection = doc.collection ?? emptyCollection();
  return createWorkspace(
    {
      id: doc.layout.id ?? newId('layout'),
      name: doc.layout.name ?? 'Imported layout',
      pieces: doc.layout.pieces,
      connections: [],
      train: doc.layout.train ?? null,
    },
    collection,
  );
}

export function serializeWorkspace(doc: WorkspaceDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { activeLayout } from '../layout/document';
import type { Collection, Layout, WorkspaceDocument } from '../layout/types';

export type UndoEntry =
  | { scope: 'layout'; layoutId: string; layout: Layout }
  | { scope: 'collection'; collection: Collection };

export class UndoStack {
  private entries: UndoEntry[] = [];

  /** Undos left. Older entries are dropped past the limit, so callers must not count. */
  get size(): number {
    return this.entries.length;
  }

  pushLayout(layout: Layout): void {
    this.entries.push({
      scope: 'layout',
      layoutId: layout.id,
      layout: structuredClone(layout),
    });
    if (this.entries.length > 40) this.entries.shift();
  }

  pushCollection(collection: Collection): void {
    this.entries.push({ scope: 'collection', collection: structuredClone(collection) });
    if (this.entries.length > 40) this.entries.shift();
  }

  undo(doc: WorkspaceDocument): WorkspaceDocument | null {
    const previous = this.entries.pop();
    if (!previous) return null;
    if (previous.scope === 'collection') {
      return {
        ...doc,
        revision: doc.revision + 1,
        collection: previous.collection,
      };
    }
    return {
      ...doc,
      revision: doc.revision + 1,
      layouts: doc.layouts.map((item) =>
        item.id === previous.layoutId
          ? { ...previous.layout, revision: item.revision + 1 }
          : item,
      ),
    };
  }
}

export function withLayoutUndo(
  undo: UndoStack,
  doc: WorkspaceDocument,
  mutate: (doc: WorkspaceDocument) => WorkspaceDocument,
): WorkspaceDocument {
  undo.pushLayout(activeLayout(doc));
  return mutate(doc);
}

export function withCollectionUndo(
  undo: UndoStack,
  doc: WorkspaceDocument,
  mutate: (doc: WorkspaceDocument) => WorkspaceDocument,
): WorkspaceDocument {
  undo.pushCollection(doc.collection);
  return mutate(doc);
}

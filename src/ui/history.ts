// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { UndoStack, type UndoEntry } from '../commands/undo';
import type { Collection, Layout, WorkspaceDocument } from '../layout/types';

/**
 * UI-side undo/redo. Layout and collection undos stay scoped the same way as
 * `UndoStack`: a redo entry holds only the layout or collection the undo replaced, so
 * redo leaves every other layout and the active layout alone.
 */
export class EditorHistory {
  private readonly undoStack = new UndoStack();
  private readonly redoEntries: UndoEntry[] = [];

  get canUndo(): boolean {
    return this.undoStack.size > 0;
  }

  get canRedo(): boolean {
    return this.redoEntries.length > 0;
  }

  pushLayout(layout: Layout): void {
    this.undoStack.pushLayout(layout);
    this.redoEntries.length = 0;
  }

  pushCollection(collection: Collection): void {
    this.undoStack.pushCollection(collection);
    this.redoEntries.length = 0;
  }

  /** Before a change that adds or replaces layouts. */
  pushWorkspace(document: WorkspaceDocument): void {
    this.undoStack.pushWorkspace(document);
    this.redoEntries.length = 0;
  }

  undo(doc: WorkspaceDocument): WorkspaceDocument | null {
    const whole = this.undoStack.nextScope === 'workspace';
    const next = this.undoStack.undo(doc);
    if (!next) return null;
    const entry: UndoEntry | null = whole
      ? { scope: 'workspace', document: structuredClone(doc) }
      : replacedByUndo(doc, next);
    if (entry) this.redoEntries.push(entry);
    if (this.redoEntries.length > 40) this.redoEntries.shift();
    return next;
  }

  redo(doc: WorkspaceDocument): WorkspaceDocument | null {
    for (let entry = this.redoEntries.pop(); entry; entry = this.redoEntries.pop()) {
      // Re-seed the undo stack with the state being replaced so undo after redo works.
      if (entry.scope === 'collection') {
        this.undoStack.pushCollection(doc.collection);
        return { ...doc, revision: doc.revision + 1, collection: entry.collection };
      }
      if (entry.scope === 'workspace') {
        this.undoStack.pushWorkspace(doc);
        return { ...entry.document, revision: doc.revision + 1 };
      }
      const { layoutId, layout } = entry;
      const current = doc.layouts.find((item) => item.id === layoutId);
      if (!current) continue; // The layout was deleted since the undo.
      this.undoStack.pushLayout(current);
      return {
        ...doc,
        revision: doc.revision + 1,
        layouts: doc.layouts.map((item) =>
          item.id === layoutId ? { ...layout, revision: item.revision + 1 } : item,
        ),
      };
    }
    return null;
  }
}

/** The layout or collection that an undo from `doc` to `next` replaced. */
function replacedByUndo(
  doc: WorkspaceDocument,
  next: WorkspaceDocument,
): UndoEntry | null {
  if (next.collection !== doc.collection) {
    return { scope: 'collection', collection: structuredClone(doc.collection) };
  }
  const layout = doc.layouts.find((item, index) => next.layouts[index] !== item);
  return layout
    ? { scope: 'layout', layoutId: layout.id, layout: structuredClone(layout) }
    : null;
}

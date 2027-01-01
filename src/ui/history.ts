import { UndoStack } from '../commands/undo';
import type { Collection, Layout, WorkspaceDocument } from '../layout/types';

/**
 * UI-side undo/redo. Layout and collection undos stay scoped the same way as
 * `UndoStack`; redo stores the workspace snapshot taken just before an undo, with the scope it covers.
 */
export class EditorHistory {
  private readonly undoStack = new UndoStack();
  private readonly redoDocs: {
    doc: WorkspaceDocument;
    scope: 'layout' | 'collection';
  }[] = [];

  get canUndo(): boolean {
    return this.undoDepth > 0;
  }

  get canRedo(): boolean {
    return this.redoDocs.length > 0;
  }

  private undoDepth = 0;

  pushLayout(layout: Layout): void {
    this.undoStack.pushLayout(layout);
    this.undoDepth += 1;
    this.redoDocs.length = 0;
  }

  pushCollection(collection: Collection): void {
    this.undoStack.pushCollection(collection);
    this.undoDepth += 1;
    this.redoDocs.length = 0;
  }

  undo(doc: WorkspaceDocument): WorkspaceDocument | null {
    const next = this.undoStack.undo(doc);
    if (!next) return null;
    this.undoDepth = Math.max(0, this.undoDepth - 1);
    this.redoDocs.push({
      doc: structuredClone(doc),
      scope: next.collection === doc.collection ? 'layout' : 'collection',
    });
    if (this.redoDocs.length > 40) this.redoDocs.shift();
    return next;
  }

  redo(doc: WorkspaceDocument): WorkspaceDocument | null {
    const previous = this.redoDocs.pop();
    if (!previous) return null;
    // Re-seed the undo stack with the current document so undo after redo works.
    if (previous.scope === 'collection') {
      this.undoStack.pushCollection(doc.collection);
    } else {
      const current = doc.layouts.find((item) => item.id === doc.activeLayoutId);
      if (current) this.undoStack.pushLayout(current);
    }
    this.undoDepth += 1;
    return {
      ...previous.doc,
      revision: doc.revision + 1,
    };
  }
}

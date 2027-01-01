import { describe, expect, it } from 'vitest';
import {
  placePiece,
  setActiveLayout,
  setCollectionQuantity,
} from '../src/commands/workspace';
import { defaultCollection, quantityOf } from '../src/layout/collection';
import { activeLayout, createWorkspace, emptyLayout } from '../src/layout/document';
import type { WorkspaceDocument } from '../src/layout/types';
import { EditorHistory } from '../src/ui/history';

function twoLayouts(): WorkspaceDocument {
  const a = { ...emptyLayout('A'), id: 'A' };
  const b = { ...emptyLayout('B'), id: 'B' };
  return { ...createWorkspace(a, defaultCollection()), layouts: [a, b] };
}

const count = (doc: WorkspaceDocument, id: string): number =>
  doc.layouts.find((layout) => layout.id === id)!.pieces.length;

function addStraight(doc: WorkspaceDocument, history: EditorHistory): WorkspaceDocument {
  history.pushLayout(activeLayout(doc));
  return placePiece(doc, 'straight_long', 0, 0);
}

describe('editor history scope', () => {
  it('undoes after redo when the layout was switched', () => {
    const history = new EditorHistory();
    const edited = addStraight(twoLayouts(), history);
    const onB = setActiveLayout(edited, 'B');
    const undone = history.undo(onB)!;
    expect(count(undone, 'A')).toBe(0);
    const redone = history.redo(undone)!;
    expect(count(redone, 'A')).toBe(1);
    expect(redone.activeLayoutId).toBe('B');
    const again = history.undo(redone)!;
    expect(count(again, 'A')).toBe(0);
    expect(count(again, 'B')).toBe(0);
    expect(again.activeLayoutId).toBe('B');
  });

  it('redoes a layout without touching other layouts, the collection, or the active layout', () => {
    const history = new EditorHistory();
    const undone = history.undo(addStraight(twoLayouts(), history))!;
    // Changes made outside the history between the undo and the redo.
    let doc = setActiveLayout(undone, 'B');
    doc = placePiece(doc, 'straight_long', 0, 0);
    doc = setCollectionQuantity(doc, 'curve_large', 3);
    const redone = history.redo(doc)!;
    expect(count(redone, 'A')).toBe(1);
    expect(count(redone, 'B')).toBe(1);
    expect(quantityOf(redone.collection, 'curve_large')).toBe(3);
    expect(redone.activeLayoutId).toBe('B');
    expect(redone.revision).toBe(doc.revision + 1);
  });

  it('undoes, redoes, and undoes a collection change', () => {
    const history = new EditorHistory();
    const doc = twoLayouts();
    const before = quantityOf(doc.collection, 'curve_large');
    history.pushCollection(doc.collection);
    const edited = setCollectionQuantity(doc, 'curve_large', 1);
    const undone = history.undo(edited)!;
    expect(quantityOf(undone.collection, 'curve_large')).toBe(before);
    // A layout change outside the history must survive the collection redo.
    const redone = history.redo(placePiece(undone, 'straight_long', 0, 0))!;
    expect(quantityOf(redone.collection, 'curve_large')).toBe(1);
    expect(count(redone, 'A')).toBe(1);
    const again = history.undo(redone)!;
    expect(quantityOf(again.collection, 'curve_large')).toBe(before);
    expect(count(again, 'A')).toBe(1);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
  });

  it('skips a redo whose layout was deleted', () => {
    const history = new EditorHistory();
    const undone = history.undo(addStraight(twoLayouts(), history))!;
    const onlyB = {
      ...undone,
      layouts: undone.layouts.filter((layout) => layout.id === 'B'),
      activeLayoutId: 'B',
    };
    expect(history.redo(onlyB)).toBeNull();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });
});

describe('undo depth', () => {
  it('disables undo once the 40 kept entries are used', () => {
    const history = new EditorHistory();
    let doc = createWorkspace(emptyLayout('A'), defaultCollection());
    for (let i = 0; i < 45; i += 1) history.pushLayout(doc.layouts[0]!);
    let undos = 0;
    while (history.canUndo) {
      const next = history.undo(doc);
      expect(next).not.toBeNull();
      doc = next!;
      undos += 1;
    }
    expect(undos).toBe(40);
    expect(history.undo(doc)).toBeNull();
    while (history.canRedo) doc = history.redo(doc)!;
    expect(history.canUndo).toBe(true);
  });
});

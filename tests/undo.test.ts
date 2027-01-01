import { describe, expect, it } from 'vitest';
import { UndoStack } from '../src/commands/undo';
import { createWorkspace } from '../src/layout/document';
import { defaultCollection, quantityOf } from '../src/layout/collection';
import { buildOvalLayout } from '../src/layout/samples';
import { setCollectionQuantity } from '../src/commands/workspace';

describe('undo stack', () => {
  it('restores a layout without rewinding the collection or revision', () => {
    const doc = createWorkspace(buildOvalLayout(), defaultCollection());
    const stack = new UndoStack();
    stack.pushLayout(doc.layouts[0]!);
    const edited = {
      ...doc,
      revision: 4,
      layouts: [{ ...doc.layouts[0]!, pieces: [], connections: [], revision: 3 }],
    };
    const restored = stack.undo(edited)!;
    expect(restored.layouts[0]!.pieces.length).toBe(12);
    expect(restored.revision).toBe(5);
    expect(quantityOf(restored.collection, 'curve_large')).toBe(24);
  });

  it('restores only the collection', () => {
    const doc = createWorkspace(buildOvalLayout(), defaultCollection());
    const stack = new UndoStack();
    stack.pushCollection(doc.collection);
    const edited = setCollectionQuantity(doc, 'curve_large', 1);
    const restored = stack.undo(edited)!;
    expect(quantityOf(restored.collection, 'curve_large')).toBe(24);
    expect(restored.layouts[0]!.pieces.length).toBe(12);
  });
});

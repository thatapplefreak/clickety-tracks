import { describe, expect, it } from 'vitest';
import { geometryOf } from '../src/catalog/geometry';
import { CommandError, flipRamp, updatePiece } from '../src/commands/workspace';
import { flipPiece } from '../src/editor/flip';
import { worldConnectors } from '../src/geometry/pose';
import { findConnection, rebuildConnections } from '../src/layout/connections';
import { activeLayout, createWorkspace, emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { PlacedPiece, WorkspaceDocument } from '../src/layout/types';
import { EditorHistory } from '../src/ui/history';

function workspaceOf(pieces: PlacedPiece[]): WorkspaceDocument {
  return createWorkspace({
    ...emptyLayout('Test'),
    pieces,
    connections: rebuildConnections(pieces),
  });
}

function pieceOf(doc: WorkspaceDocument, id: string): PlacedPiece {
  return activeLayout(doc).pieces.find((piece) => piece.id === id)!;
}

function endZ(doc: WorkspaceDocument, id: string, connectorId: string): number {
  const piece = pieceOf(doc, id);
  return worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === connectorId,
  )!.z;
}

function joined(doc: WorkspaceDocument, id: string, connectorId: string): boolean {
  return Boolean(findConnection(activeLayout(doc).connections, id, connectorId));
}

const ramp = (pose: Partial<PlacedPiece> = {}) =>
  makePlacedPiece('ramp_ascending', { id: 'ramp', x: 0, y: 0, ...pose });

describe('flipping a placed ramp', () => {
  it('keeps the a end at its height when a is joined', () => {
    // The ramp's high end is a, joined to elevated track.
    const doc = workspaceOf([
      ramp({ flipped: true }),
      makePlacedPiece('straight_long', { id: 'high', x: -216, y: 0, z: 64 }),
    ]);
    expect(joined(doc, 'ramp', 'a')).toBe(true);
    const next = flipRamp(doc, 'ramp');
    expect(pieceOf(next, 'ramp').flipped).toBe(false);
    expect(endZ(next, 'ramp', 'a')).toBeCloseTo(64);
    expect(endZ(next, 'ramp', 'b')).toBeCloseTo(128);
    expect(joined(next, 'ramp', 'a')).toBe(true);
  });

  it('keeps the b end at its height when only b is joined', () => {
    const doc = workspaceOf([
      ramp(),
      makePlacedPiece('bridge_arch', { id: 'bridge', x: 216, y: 0, z: 64 }),
    ]);
    const next = flipRamp(doc, 'ramp');
    expect(endZ(next, 'ramp', 'b')).toBeCloseTo(64);
    expect(endZ(next, 'ramp', 'a')).toBeCloseTo(128);
    expect(joined(next, 'ramp', 'b')).toBe(true);
  });

  it('refuses to flip a ramp joined at both ends', () => {
    const doc = workspaceOf([
      makePlacedPiece('straight_long', { id: 'low', x: -216, y: 0 }),
      ramp(),
      makePlacedPiece('bridge_arch', { id: 'bridge', x: 216, y: 0, z: 64 }),
    ]);
    expect(activeLayout(doc).connections).toHaveLength(2);
    expect(() => flipRamp(doc, 'ramp')).toThrow(/both ends/);
    expect(pieceOf(doc, 'ramp').flipped).toBe(false);
  });

  it('refuses a flip that would put the b end below the table', () => {
    const doc = workspaceOf([
      makePlacedPiece('straight_long', { id: 'low', x: -216, y: 0 }),
      ramp(),
    ]);
    expect(joined(doc, 'ramp', 'a')).toBe(true);
    expect(() => flipRamp(doc, 'ramp')).toThrow(CommandError);
    expect(() => flipRamp(doc, 'ramp')).toThrow(/below the table/);
    expect(pieceOf(doc, 'ramp')).toMatchObject({ flipped: false, z: 0 });
  });

  it('leaves z alone for a free ramp and for a patch that does not change the flip', () => {
    const doc = workspaceOf([ramp()]);
    const next = flipRamp(doc, 'ramp');
    expect(pieceOf(next, 'ramp').z).toBe(0);
    expect(endZ(next, 'ramp', 'a')).toBe(64);
    const same = updatePiece(next, 'ramp', { flipped: true });
    expect(pieceOf(same, 'ramp').z).toBe(0);
  });

  it('rejects pieces that are not ramps', () => {
    const doc = workspaceOf([makePlacedPiece('straight_long', { id: 's', x: 0, y: 0 })]);
    expect(() => flipRamp(doc, 's')).toThrow(/not a ramp/);
    expect(() => flipRamp(doc, 'missing')).toThrow(/not found/);
  });

  it('undoes, redoes, and undoes again', () => {
    const doc = workspaceOf([
      ramp(),
      makePlacedPiece('bridge_arch', { id: 'bridge', x: 216, y: 0, z: 64 }),
    ]);
    const history = new EditorHistory();
    history.pushLayout(activeLayout(doc));
    const flipped = flipRamp(doc, 'ramp');
    const undone = history.undo(flipped)!;
    expect(pieceOf(undone, 'ramp')).toMatchObject({ flipped: false, z: 0 });
    const redone = history.redo(undone)!;
    expect(pieceOf(redone, 'ramp')).toMatchObject({ flipped: true, z: 64 });
    expect(joined(redone, 'ramp', 'b')).toBe(true);
    const again = history.undo(redone)!;
    expect(pieceOf(again, 'ramp')).toMatchObject({ flipped: false, z: 0 });
  });
});

describe('flipping with undo history', () => {
  const refusable = () =>
    workspaceOf([
      makePlacedPiece('straight_long', { id: 'low', x: -216, y: 0 }),
      ramp(),
      makePlacedPiece('straight_long', { id: 'free', x: 0, y: 300 }),
    ]);

  it('records one undo step for an accepted flip', () => {
    const doc = refusable();
    const history = new EditorHistory();
    const flipped = flipPiece(doc, history, 'free');
    expect(pieceOf(flipped, 'free').flipped).toBe(true);
    expect(history.canUndo).toBe(true);
    expect(pieceOf(history.undo(flipped)!, 'free').flipped).toBe(false);
    expect(history.canUndo).toBe(false);
  });

  it('leaves an empty history empty when a flip is refused', () => {
    const history = new EditorHistory();
    expect(() => flipPiece(refusable(), history, 'ramp')).toThrow(CommandError);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });

  it('keeps pending undo and redo steps when a flip is refused', () => {
    const history = new EditorHistory();
    const once = flipPiece(refusable(), history, 'free');
    const twice = flipPiece(once, history, 'free');
    const undone = history.undo(twice)!;
    expect([history.canUndo, history.canRedo]).toEqual([true, true]);
    expect(() => flipPiece(undone, history, 'ramp')).toThrow(CommandError);
    expect([history.canUndo, history.canRedo]).toEqual([true, true]);
    expect(pieceOf(history.redo(undone)!, 'free').flipped).toBe(false);
  });
});

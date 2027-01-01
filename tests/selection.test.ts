// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import { placePiece } from '../src/commands/workspace';
import type { EditorRuntime } from '../src/editor/runtime';
import {
  deleteSelectedPieces,
  duplicateSelectedPieces,
  selectedPieces,
  togglePieceSelected,
} from '../src/editor/selection';
import { activeLayout, createWorkspace, emptyLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../src/layout/types';

type SelectionStub = Pick<
  EditorRuntime,
  'workspace' | 'selectedIds' | 'layout' | 'pushUndo' | 'commit' | 'drawUi'
>;

interface TestApp {
  app: EditorRuntime;
  stub: SelectionStub;
  pushUndo: ReturnType<typeof vi.fn<() => void>>;
  commit: ReturnType<typeof vi.fn<(next: WorkspaceDocument) => Promise<void>>>;
  drawUi: ReturnType<typeof vi.fn<() => void>>;
  calls: string[];
}

function makeApp(workspace: WorkspaceDocument, selectedIds: string[] = []): TestApp {
  const calls: string[] = [];
  const pushUndo = vi.fn<() => void>(() => {
    calls.push('pushUndo');
  });
  const commit = vi.fn<(next: WorkspaceDocument) => Promise<void>>(async (next) => {
    calls.push('commit');
    stub.workspace = next;
  });
  const drawUi = vi.fn<() => void>(() => {
    calls.push('drawUi');
  });
  const stub: SelectionStub = {
    workspace,
    selectedIds: [...selectedIds],
    layout(): Layout {
      return activeLayout(this.workspace);
    },
    pushUndo,
    commit,
    drawUi,
  };
  return {
    app: stub as unknown as EditorRuntime,
    stub,
    pushUndo,
    commit,
    drawUi,
    calls,
  };
}

function workspaceWithPieces(
  pieces: PlacedPiece[],
  withObject = false,
): { workspace: WorkspaceDocument; objectId: string | null } {
  const base: Layout = { ...emptyLayout('Test'), pieces };
  const layout = withObject ? placeObject(base, 'tree', 250, 0) : base;
  return {
    workspace: createWorkspace(layout),
    objectId: layout.objects[0]?.id ?? null,
  };
}

function threePieces(): PlacedPiece[] {
  return ['one', 'two', 'three'].map((id, index) =>
    makePlacedPiece('straight_long', { id, x: 0, y: index * 100 }),
  );
}

describe('selectedPieces', () => {
  it('returns an empty list when nothing is selected', () => {
    const { workspace } = workspaceWithPieces(threePieces());
    const { app } = makeApp(workspace);

    expect(selectedPieces(app)).toEqual([]);
  });

  it('returns pieces in the order they were picked', () => {
    const pieces = threePieces();
    const { workspace } = workspaceWithPieces(pieces);
    const { app } = makeApp(workspace, ['three', 'one']);

    expect(selectedPieces(app).map((piece) => piece.id)).toEqual(['three', 'one']);
    expect(selectedPieces(app)).toEqual([pieces[2], pieces[0]]);
  });

  it('skips ids that are no longer in the layout or refer to objects', () => {
    const { workspace, objectId } = workspaceWithPieces(threePieces(), true);
    const { app } = makeApp(workspace, ['gone', 'two', objectId!, 'one', 'missing']);

    expect(selectedPieces(app).map((piece) => piece.id)).toEqual(['two', 'one']);
  });
});

describe('togglePieceSelected', () => {
  it('adds a piece to the selection and redraws the UI', () => {
    const { workspace } = workspaceWithPieces(threePieces());
    const { app, stub, drawUi } = makeApp(workspace);

    togglePieceSelected(app, 'two');
    expect(stub.selectedIds).toEqual(['two']);
    expect(drawUi).toHaveBeenCalledTimes(1);

    togglePieceSelected(app, 'one');
    expect(stub.selectedIds).toEqual(['two', 'one']);
    expect(drawUi).toHaveBeenCalledTimes(2);
  });

  it('removes an already selected piece while keeping the rest in pick order', () => {
    const { workspace } = workspaceWithPieces(threePieces());
    const { app, stub, drawUi } = makeApp(workspace, ['three', 'one', 'two']);

    togglePieceSelected(app, 'one');
    expect(stub.selectedIds).toEqual(['three', 'two']);
    expect(drawUi).toHaveBeenCalledTimes(1);

    togglePieceSelected(app, 'three');
    togglePieceSelected(app, 'two');
    expect(stub.selectedIds).toEqual([]);
    expect(drawUi).toHaveBeenCalledTimes(3);
  });

  it('lets go of a selected object or stale id when toggling a piece', () => {
    const { workspace, objectId } = workspaceWithPieces(threePieces(), true);
    const { app, stub, drawUi } = makeApp(workspace, [objectId!, 'gone']);

    togglePieceSelected(app, 'one');
    expect(stub.selectedIds).toEqual(['one']);
    expect(drawUi).toHaveBeenCalledTimes(1);
  });
});

describe('deleteSelectedPieces', () => {
  it('returns false without pushing undo or committing when nothing is selected', () => {
    const { workspace } = workspaceWithPieces(threePieces());
    const { app, pushUndo, commit } = makeApp(workspace);

    expect(deleteSelectedPieces(app)).toBe(false);
    expect(pushUndo).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('returns false when only stale ids or objects are selected', () => {
    const { workspace, objectId } = workspaceWithPieces(threePieces(), true);
    const { app, pushUndo, commit } = makeApp(workspace, ['gone', objectId!]);

    expect(deleteSelectedPieces(app)).toBe(false);
    expect(pushUndo).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('deletes the selected pieces as one undo step and commits', () => {
    let doc = createWorkspace(emptyLayout('Test'));
    for (const x of [-216, 0, 216]) doc = placePiece(doc, 'straight_long', x, 0);
    const [a, b, c] = activeLayout(doc).pieces.map((piece) => piece.id);
    expect(activeLayout(doc).connections).toHaveLength(2);

    const { app, stub, pushUndo, commit, calls } = makeApp(doc, [c!, 'gone', a!]);
    let piecesAtUndo: string[] = [];
    pushUndo.mockImplementation(() => {
      calls.push('pushUndo');
      piecesAtUndo = stub.layout().pieces.map((piece) => piece.id);
    });

    expect(deleteSelectedPieces(app)).toBe(true);
    expect(pushUndo).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['pushUndo', 'commit']);
    expect(piecesAtUndo).toEqual([a, b, c]);

    const committed = commit.mock.calls[0]![0];
    expect(activeLayout(committed).pieces.map((piece) => piece.id)).toEqual([b]);
    expect(activeLayout(committed).connections).toEqual([]);
  });
});

describe('duplicateSelectedPieces', () => {
  it('returns false without pushing undo or committing when nothing is selected', () => {
    const { workspace } = workspaceWithPieces(threePieces());
    const { app, stub, pushUndo, commit } = makeApp(workspace);

    expect(duplicateSelectedPieces(app)).toBe(false);
    expect(pushUndo).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    expect(stub.selectedIds).toEqual([]);
  });

  it('returns false when only stale ids or objects are selected', () => {
    const { workspace, objectId } = workspaceWithPieces(threePieces(), true);
    const { app, stub, pushUndo, commit } = makeApp(workspace, ['gone', objectId!]);

    expect(duplicateSelectedPieces(app)).toBe(false);
    expect(pushUndo).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    expect(stub.selectedIds).toEqual(['gone', objectId!]);
  });

  it('duplicates selected pieces as one undo step, selects the copies, and commits', () => {
    let doc = createWorkspace(emptyLayout('Test'));
    for (const x of [-216, 0, 216]) doc = placePiece(doc, 'straight_long', x, 0);
    const [a, b, c] = activeLayout(doc).pieces.map((piece) => piece.id);

    const { app, stub, pushUndo, commit, calls } = makeApp(doc, [b!, 'gone', a!]);
    let piecesAtUndo: string[] = [];
    let selectedAtCommit: string[] = [];
    pushUndo.mockImplementation(() => {
      calls.push('pushUndo');
      piecesAtUndo = stub.layout().pieces.map((piece) => piece.id);
    });
    commit.mockImplementation(async (next) => {
      calls.push('commit');
      selectedAtCommit = [...stub.selectedIds];
      stub.workspace = next;
    });

    expect(duplicateSelectedPieces(app)).toBe(true);
    expect(pushUndo).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['pushUndo', 'commit']);
    expect(piecesAtUndo).toEqual([a, b, c]);

    const committedLayout = activeLayout(commit.mock.calls[0]![0]);
    const copyIds = committedLayout.pieces.slice(3).map((piece) => piece.id);
    expect(copyIds).toHaveLength(2);
    expect(copyIds).not.toContain(a);
    expect(copyIds).not.toContain(b);
    expect(copyIds).not.toContain(c);
    expect(stub.selectedIds).toEqual(copyIds);
    expect(selectedAtCommit).toEqual(copyIds);
    // Original 2 connections plus the 1 internal connection between the two copied pieces.
    expect(committedLayout.connections).toHaveLength(3);
  });
});

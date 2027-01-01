import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachPiece,
  closeActiveLoop,
  createEmptyWorkspace,
  deletePiece,
  dropPiece,
  placePiece,
  toggleSwitch,
  updatePiece,
} from '../src/commands/workspace';
import { dragPiece } from '../src/editor/drag';
import { bindInput } from '../src/editor/input';
import type { EditorRuntime } from '../src/editor/runtime';
import { autoConnect } from '../src/layout/closeLoop';
import { validateConnections, withRebuiltConnections } from '../src/layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  replaceActiveLayout,
} from '../src/layout/document';
import { unusedConnectors } from '../src/layout/graph';
import { makePlacedPiece } from '../src/layout/piece';
import { buildFigureEightLayout, buildOvalLayout } from '../src/layout/samples';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../src/layout/types';
import { EditorHistory } from '../src/ui/history';

const OVAL = buildOvalLayout().pieces;

function docOf(pieces: PlacedPiece[]): WorkspaceDocument {
  return createWorkspace(withRebuiltConnections({ ...emptyLayout('Test'), pieces }));
}

/** A straight at the origin whose socket end `b` is at x = 108. */
const left = () => makePlacedPiece('straight_long', { id: 'left', x: 0, y: 0 });

/** An oval whose last joint is open by `gap` mm, with the pieces in loop order. */
function gappedOval(gap: number): Layout {
  const pieces = OVAL.map((piece, index) =>
    index === 11 ? { ...piece, y: piece.y + gap } : piece,
  );
  // Spread part of the gap so that only the joint between the first and last is open.
  const spread = pieces.map((piece, index) =>
    index === 0 || index === 11 ? piece : { ...piece, y: piece.y + (gap * index) / 11 },
  );
  return withRebuiltConnections({ ...emptyLayout('Oval'), pieces: spread });
}

describe('auto-connect', () => {
  it('closes an oval placed piece by piece, with every click a little off', () => {
    let doc = createEmptyWorkspace();
    OVAL.forEach((piece, index) => {
      const off = index === 0 ? 0 : 7;
      doc = placePiece(
        doc,
        piece.typeId,
        piece.x + off,
        piece.y - off,
        piece.rotation,
        piece.flipped,
      );
      // Until the last piece, the run of track has its two free ends.
      const open = unusedConnectors(activeLayout(doc)).length;
      expect(open).toBe(index === OVAL.length - 1 ? 0 : 2);
    });
    expect(activeLayout(doc).connections).toHaveLength(12);
    expect(validateConnections(activeLayout(doc))).toEqual([]);
    // The close_loop tool has nothing left to do, which is not an error.
    expect(closeActiveLoop(doc)).toBe(doc);
  });

  it('shares a gap along the loop when the last piece is placed', () => {
    const built = buildFigureEightLayout(false);
    const last = built.pieces.at(-1)!;
    const before = docOf(built.pieces.slice(0, -1));
    const doc = placePiece(
      before,
      last.typeId,
      last.x,
      last.y,
      last.rotation,
      last.flipped,
    );
    const layout = activeLayout(doc);
    expect(unusedConnectors(layout)).toEqual([]);
    expect(layout.connections).toHaveLength(18);
    expect(validateConnections(layout)).toEqual([]);
  });

  it('joins a loop open by more than one joint can stretch', () => {
    const open = gappedOval(9);
    expect(unusedConnectors(open)).toHaveLength(2);
    const closed = autoConnect(open, open.pieces[11]!.id);
    expect(unusedConnectors(closed)).toEqual([]);
    expect(validateConnections(closed)).toEqual([]);
  });

  it('leaves a loop open when the gap is wider than a snap', () => {
    const open = gappedOval(27);
    expect(unusedConnectors(open)).toHaveLength(2);
    const after = autoConnect(open, open.pieces[11]!.id);
    expect(unusedConnectors(after)).toHaveLength(2);
    expect(after.pieces).toEqual(open.pieces);
  });

  it('moves a siding with the loop it hangs from', () => {
    // An oval with a switch in one side, and a siding off the switch.
    const turn = Array.from({ length: 4 }, () => 'curve_large');
    const types = ['straight_medium', ...turn, 'switch_left', ...turn];
    let doc = placePiece(createEmptyWorkspace(), types[0]!, 0, 0);
    for (const typeId of types.slice(1)) {
      const last = activeLayout(doc).pieces.at(-1)!;
      const exit = last.typeId === 'switch_left' ? 'main' : 'b';
      const enter = typeId === 'switch_left' ? 'stem' : 'a';
      doc = attachPiece(doc, typeId, last.id, exit, enter);
    }
    const points = activeLayout(doc).pieces[5]!;
    doc = attachPiece(doc, 'straight_short', points.id, 'diverge', 'a');
    const whole = activeLayout(doc);
    expect(whole.connections).toHaveLength(11);

    // Open the loop, with the siding still tight against its switch.
    const open = withRebuiltConnections({
      ...whole,
      pieces: whole.pieces.map((piece, index) => ({
        ...piece,
        y: piece.y + (9 * (index === 10 ? 5 : index)) / 9,
      })),
    });
    expect(open.connections).toHaveLength(10);
    const closed = autoConnect(open, open.pieces[9]!.id);
    expect(closed.connections).toHaveLength(11);
    expect(validateConnections(closed)).toEqual([]);
    const siding = closed.connections.find((joint) =>
      [joint.aPieceId, joint.bPieceId].includes(open.pieces[10]!.id),
    )!;
    expect(siding.flexMm).toBeCloseTo(0);
  });

  it('joins ends that already sit together, without moving them', () => {
    const pieces = [
      left(),
      makePlacedPiece('straight_long', { id: 'right', x: 218, y: 1 }),
    ];
    const layout = autoConnect({ ...emptyLayout('Test'), pieces }, 'left');
    expect(layout.connections).toHaveLength(1);
    expect(layout.pieces).toEqual(pieces);
  });

  it('shares a small gap between both ends of a piece laid between two runs', () => {
    const far = makePlacedPiece('straight_long', { id: 'far', x: 437, y: 0 });
    const doc = placePiece(docOf([left(), far]), 'straight_long', 214, 2);
    const layout = activeLayout(doc);
    expect(layout.connections).toHaveLength(2);
    expect(layout.pieces.slice(0, 2)).toEqual([left(), far]);
    expect(validateConnections(layout)).toEqual([]);
  });

  it.each([
    ['too far apart', { x: 216 + 40 }],
    ['at different heights', { x: 216, z: 4 }],
    ['peg to peg', { x: 216, rotation: Math.PI }],
    ['at an angle', { x: 216, y: 15, rotation: 0.3 }],
  ])('leaves ends open that are %s', (_name, pose) => {
    const right = makePlacedPiece('straight_long', { id: 'right', y: 0, ...pose });
    const layout = activeLayout(dropPiece(docOf([left(), right]), 'right'));
    expect(layout.connections).toEqual([]);
    expect(layout.pieces).toEqual([left(), right]);
  });

  it('nudges only track joined to the piece that moved', () => {
    const open = gappedOval(9);
    const away = makePlacedPiece('switch_left', { id: 'away', x: 2000, y: 0 });
    const doc = createWorkspace({ ...open, pieces: [...open.pieces, away] });
    for (const next of [
      updatePiece(doc, 'away', { x: 2100 }),
      toggleSwitch(doc, 'away'),
      deletePiece(doc, 'away'),
    ]) {
      expect(activeLayout(next).pieces.slice(0, 12)).toEqual(open.pieces);
    }
  });

  it('undoes the piece and the joint it closed in one step', () => {
    const before = docOf(OVAL.slice(0, -1));
    const history = new EditorHistory();
    history.pushLayout(activeLayout(before));
    const last = OVAL.at(-1)!;
    const after = placePiece(before, last.typeId, last.x + 6, last.y, last.rotation);
    expect(unusedConnectors(activeLayout(after))).toEqual([]);
    const undone = activeLayout(history.undo(after)!);
    expect(undone.pieces).toEqual(activeLayout(before).pieces);
    expect(undone.connections).toEqual(activeLayout(before).connections);
    expect(history.canUndo).toBe(false);
  });
});

describe('auto-connect after a 2D drag', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('closes the loop when its last piece is dropped in, as one undo step', () => {
    vi.stubGlobal('window', { addEventListener: () => undefined });
    const last = OVAL.at(-1)!;
    const handlers = new Map<string, (event: unknown) => void>();
    const app = {
      workspace: docOf([...OVAL.slice(0, -1), { ...last, x: last.x + 300 }]),
      layout: () => activeLayout(app.workspace),
      pointers: new Map(),
      trains: [],
      placingTypeId: null,
      placingObjectId: null,
      dragging: null,
      undos: 0,
      pushUndo: () => (app.undos += 1),
      drawUi: () => undefined,
      commit: (next: WorkspaceDocument) => (app.workspace = next),
      scene: {
        screenToWorld: (x: number, y: number) => ({ x, y }),
        hitPiece: (layout: Layout) => layout.pieces.at(-1),
      },
      ui: {
        canvas: {
          addEventListener: (type: string, handler: (event: unknown) => void) =>
            handlers.set(type, handler),
          setPointerCapture: () => undefined,
        },
      },
    };
    bindInput(app as unknown as EditorRuntime);
    const at = (x: number, y: number) => ({
      pointerId: 1,
      button: 0,
      clientX: x,
      clientY: y,
    });
    const revision = app.layout().revision;
    handlers.get('pointerdown')!(at(last.x + 300, last.y));
    handlers.get('pointermove')!(at(last.x + 100, last.y));
    handlers.get('pointermove')!(at(last.x + 5, last.y + 5));
    handlers.get('pointerup')!(at(last.x + 5, last.y + 5));
    expect(unusedConnectors(app.layout())).toEqual([]);
    expect(app.undos).toBe(1);
    // The views redraw joints when the revision changes.
    expect(app.layout().revision).toBeGreaterThan(revision);
  });

  it('opens the joints again when a piece is dragged away', () => {
    const doc = docOf(OVAL);
    const id = OVAL[3]!.id;
    const pieces = dragPiece(activeLayout(doc), id, 3000, 3000);
    const next = dropPiece(
      replaceActiveLayout(doc, { ...activeLayout(doc), pieces }),
      id,
    );
    expect(unusedConnectors(activeLayout(next))).toHaveLength(4);
  });
});

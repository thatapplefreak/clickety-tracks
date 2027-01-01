import { PerspectiveCamera } from 'three';
import { frameLayout, layoutPoints } from '../src/render3d/camera';
import { describe, expect, it } from 'vitest';
import { createEditor3D } from '../src/editor/editor3d';
import { ghostPose, type GhostTarget } from '../src/editor/ghost';
import type { EditorRuntime } from '../src/editor/runtime';
import { rebuildConnections } from '../src/layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  replaceActiveLayout,
} from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { PlacedPiece, TrainState, WorkspaceDocument } from '../src/layout/types';
import { createTrainOnLayout, PathHistory } from '../src/train/follower';
import { beginDerail } from '../src/train/wreck';

/** The parts of the runtime the 3D hooks use, without a DOM. */
function fakeApp(pieces: PlacedPiece[]) {
  const app = {
    workspace: createWorkspace({
      ...emptyLayout('Test'),
      pieces,
      connections: rebuildConnections(pieces),
    }),
    dragging: null as EditorRuntime['dragging'],
    selectedId: null as string | null,
    placingTypeId: null as string | null,
    placingObjectId: null as string | null,
    ghost: null as PlacedPiece | null,
    trains: [] as TrainState[],
    histories: [] as PathHistory[],
    ui: {
      status: { textContent: '', dataset: {} as Record<string, string> },
      toast: { show: () => undefined },
    },
    undos: 0,
    commits: 0,
    layout: () => activeLayout(app.workspace),
    pushUndo: () => {
      app.undos += 1;
    },
    draws: 0,
    drawUi: () => {
      app.draws += 1;
    },
    placeGhost: (world: GhostTarget) => {
      app.ghost = ghostPose(app.layout(), app.placingTypeId!, world, app.ghost).ghost;
    },
    commitGhost: () => {
      const placed = { ...app.ghost!, id: 'placed' };
      const pieces = [...app.layout().pieces, placed];
      return app.commit(replaceActiveLayout(app.workspace, { ...app.layout(), pieces }));
    },
    commit: (next: WorkspaceDocument) => {
      app.workspace = next;
      app.commits += 1;
      return Promise.resolve();
    },
  };
  const piece = (id: string): PlacedPiece =>
    app.layout().pieces.find((item) => item.id === id)!;
  return { app, piece, editor: createEditor3D(app as unknown as EditorRuntime) };
}

describe('3D drag of an elevated piece', () => {
  // A riser deck at 64 mm with a straight joined to it, and low track far away.
  const scene = () =>
    fakeApp([
      makePlacedPiece('riser_64', { id: 'riser', x: 0, y: 0 }),
      makePlacedPiece('straight_short', { id: 'top', x: 108, y: 0, z: 64 }),
      makePlacedPiece('straight_short', { id: 'low', x: 0, y: 400 }),
    ]);

  it('gets its height back after brushing low track', () => {
    const { piece, editor } = scene();
    editor.beginDrag('top', 110, 2);
    editor.dragTo('top', 110, 403);
    expect(piece('top').y).toBeCloseTo(400);
    expect(piece('top').z).toBe(0);
    editor.dragTo('top', 300, 200);
    expect(piece('top')).toMatchObject({ x: 298, y: 198, z: 64 });
    editor.dragTo('top', 112, 3);
    expect(piece('top')).toMatchObject({ x: 108, z: 64 });
  });

  it('drops to the table on release when nothing holds it', () => {
    const { app, piece, editor } = scene();
    editor.beginDrag('top', 110, 2);
    editor.dragTo('top', 300, 200);
    expect(piece('top').z).toBe(64);
    editor.endDrag();
    expect(piece('top')).toMatchObject({ x: 298, y: 198, z: 0 });
    expect(app.layout().connections).toHaveLength(0);
    expect(app).toMatchObject({ dragging: null, undos: 1, commits: 1 });
  });

  it('keeps its height on release over a riser deck or at a joint', () => {
    const over = scene();
    over.editor.beginDrag('top', 108, 0);
    over.editor.dragTo('top', 30, 10);
    over.editor.endDrag();
    expect(over.piece('top').z).toBe(64);

    const joined = scene();
    joined.editor.beginDrag('top', 108, 0);
    joined.editor.dragTo('top', 112, 4);
    joined.editor.endDrag();
    expect(joined.piece('top')).toMatchObject({ x: 108, z: 64 });
    expect(joined.app.layout().connections).toHaveLength(1);
  });

  it('leaves an unsupported piece where it is on a click without a move', () => {
    const { app, piece, editor } = fakeApp([
      makePlacedPiece('straight_short', { id: 'top', x: 0, y: 0, z: 64 }),
    ]);
    editor.beginDrag('top', 1, 1);
    editor.endDrag();
    expect(piece('top').z).toBe(64);
    expect(app).toMatchObject({ dragging: null, undos: 0, commits: 0 });
  });

  it('adds one undo for a whole drag, from before it moved', () => {
    const { app, editor } = scene();
    const before = app.layout();
    let saved: unknown;
    const push = app.pushUndo;
    app.pushUndo = () => {
      saved = app.layout();
      push();
    };
    editor.beginDrag('top', 110, 2);
    expect(app.undos).toBe(0);
    editor.dragTo('top', 300, 200);
    editor.dragTo('top', 310, 210);
    editor.endDrag();
    expect(app.undos).toBe(1);
    expect(saved).toBe(before);
  });
});

describe('3D editor hooks', () => {
  it('places the chosen object and reports a spot off the table', () => {
    const { app, editor } = fakeApp([]);
    expect(editor.placeObjectAt(10, 20)).toBe(false);
    app.placingObjectId = 'station';
    expect(editor.placeObjectAt(10, 20)).toBe(true);
    expect(app.layout().objects).toMatchObject([{ name: 'Station', x: 10, y: 20 }]);
    expect(app).toMatchObject({ undos: 1, commits: 1 });

    expect(editor.placeObjectAt(1e6, 0)).toBe(true);
    expect(app.ui.status).toMatchObject({
      textContent: 'Object is outside the table.',
      dataset: { kind: 'error' },
    });
    expect(app).toMatchObject({ undos: 1, commits: 1 });
  });

  it('drags an object as one undo step and holds it on the table', () => {
    const { app, editor } = fakeApp([]);
    app.placingObjectId = 'tree';
    editor.placeObjectAt(10, 20);
    const { id } = app.layout().objects[0]!;
    expect(app.selectedId).toBe(id);
    editor.beginDrag(id, 12, 20);
    editor.endDrag();
    expect(app).toMatchObject({ undos: 1, commits: 1, dragging: null });

    editor.beginDrag(id, 12, 20);
    editor.dragTo(id, 50, 60);
    editor.dragTo(id, 112, -80);
    expect(app.layout().objects[0]).toMatchObject({ x: 110, y: -80, z: 0 });
    editor.dragTo(id, 9000, -80);
    editor.endDrag();
    expect(app.layout().objects[0]).toMatchObject({ x: 600, y: -80 });
    expect(app).toMatchObject({ undos: 2, commits: 2, dragging: null });
  });

  it('joins a new piece to the height it was aimed at', () => {
    const { app, piece, editor } = fakeApp([
      makePlacedPiece('straight_long', { id: 'low', x: 0, y: 0 }),
      makePlacedPiece('straight_long', { id: 'high', x: 0, y: 0, z: 64 }),
    ]);
    expect(editor.snapsAt(216, 0, 64)).toBe(false);
    app.placingTypeId = 'straight_long';
    expect(editor.snapsAt(216, 0, 64)).toBe(true);
    expect(editor.snapsAt(216, 0, 30)).toBe(false);
    expect(editor.snapsAt(300, 0, 64)).toBe(false);
    editor.hoverPlace(218, 2);
    expect(app.ghost!.z).toBe(0);
    editor.placeAt(218, 2, 64);
    expect(piece('placed')).toMatchObject({ z: 64 });
  });

  it('re-rails only a wrecked train near the point', () => {
    const { app, editor } = fakeApp([
      makePlacedPiece('straight_long', { id: 'track', x: 0, y: 0 }),
    ]);
    const train = createTrainOnLayout(app.layout(), undefined, 0)!;
    app.trains = [train];
    app.histories = [new PathHistory()];
    app.histories[0]!.seed(app.layout(), train);
    expect(editor.rerailAt(0, 0)).toBe(false);
    const wrecked = beginDerail(app.layout(), train, app.histories[0]);
    app.trains = [wrecked];
    const at = wrecked.wreck![0]!;
    expect(editor.rerailAt(at.x + 500, at.y)).toBe(false);
    expect(app.draws).toBe(0);
    expect(editor.rerailAt(at.x, at.y)).toBe(true);
    expect(app.trains[0]!.motion).not.toBe('derailing');
    expect(app.draws).toBe(1);
  });
});

describe('3D tap', () => {
  it('raises and lowers a lifting bridge, and leaves other pieces alone', () => {
    const { app, piece, editor } = fakeApp([
      makePlacedPiece('bridge_lifting', { id: 'bridge', x: 0, y: 0 }),
      makePlacedPiece('straight_short', { id: 'low', x: 0, y: 400 }),
    ]);
    editor.tap!('bridge');
    expect(piece('bridge').raised).toBe(true);
    editor.tap!('bridge');
    expect(piece('bridge').raised).toBeUndefined();
    expect(app).toMatchObject({ undos: 2, commits: 2 });
    editor.tap!('low');
    expect(app).toMatchObject({ undos: 2, commits: 2 });
  });
});

describe('3D overlay clearance', () => {
  it.each([
    [0.08, 0.25],
    [0.25, 0.08],
  ])('fits between top %s and bottom %s', (top, bottom) => {
    const layout = emptyLayout('Table');
    const camera = new PerspectiveCamera(45, 2, 1, 20000);
    const { fit } = frameLayout(layout, camera.fov, camera.aspect, { top, bottom });
    camera.position.copy(fit.position);
    camera.lookAt(fit.target);
    camera.updateMatrixWorld();
    for (const point of layoutPoints(layout)) {
      const screenY = (1 - point.project(camera).y) / 2;
      expect(screenY).toBeGreaterThan(top);
      expect(screenY).toBeLessThan(1 - bottom);
    }
  });
});

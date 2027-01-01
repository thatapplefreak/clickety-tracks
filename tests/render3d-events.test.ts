import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece, TrainState } from '../src/layout/types';
import { layoutToThree } from '../src/render3d/coords';
import { syncVehicleMeshes } from '../src/render3d/trainMesh';
import { TrackView3D, type TrackView3DEditor } from '../src/render3d/view';
import { createTrainOnLayout } from '../src/train/follower';
import { beginDerail } from '../src/train/wreck';

// Node has no WebGL. Everything else in the view is the real thing.
vi.mock('three', async (original) => ({
  ...(await original<typeof THREE>()),
  WebGLRenderer: class {
    shadowMap = {};
    setPixelRatio = vi.fn();
    setClearColor = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
  },
}));

const SIZE = 600;

class FakeCanvas extends EventTarget {
  readonly style = {};
  readonly clientWidth = SIZE;
  readonly clientHeight = SIZE;
  readonly ownerDocument = new EventTarget();
  readonly setPointerCapture = vi.fn();
  readonly releasePointerCapture = vi.fn();
  getRootNode(): EventTarget {
    return this.ownerDocument;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: SIZE, height: SIZE };
  }
}

function fakeEditor() {
  return {
    selectedId: vi.fn<TrackView3DEditor['selectedId']>(() => null),
    placingTypeId: vi.fn<TrackView3DEditor['placingTypeId']>(() => null),
    ghost: vi.fn<TrackView3DEditor['ghost']>(() => null),
    snapOk: vi.fn<TrackView3DEditor['snapOk']>(() => false),
    select: vi.fn<TrackView3DEditor['select']>(),
    toggleSelected: vi.fn<TrackView3DEditor['toggleSelected']>(() => false),
    beginDrag: vi.fn<TrackView3DEditor['beginDrag']>(),
    dragTo: vi.fn<TrackView3DEditor['dragTo']>(),
    endDrag: vi.fn<TrackView3DEditor['endDrag']>(),
    snapsAt: vi.fn<TrackView3DEditor['snapsAt']>(() => false),
    hoverPlace: vi.fn<TrackView3DEditor['hoverPlace']>(),
    placeAt: vi.fn<TrackView3DEditor['placeAt']>(),
    placeObjectAt: vi.fn<TrackView3DEditor['placeObjectAt']>(() => false),
    stopPlacing: vi.fn<TrackView3DEditor['stopPlacing']>(() => false),
    rerailAt: vi.fn<TrackView3DEditor['rerailAt']>(() => false),
  };
}

function layoutOf(...pieces: PlacedPiece[]): Layout {
  return { ...emptyLayout('Test'), pieces };
}

function setup(layout: Layout, trains: TrainState[] = []) {
  const canvas = new FakeCanvas();
  const editor = fakeEditor();
  const view = new TrackView3D(canvas as unknown as HTMLCanvasElement, editor);
  const draw = (items = trains): void => {
    view.render(
      layout,
      items.map((train) => ({ train })),
    );
    // The real renderer does this on every draw.
    view.scene.updateMatrixWorld(true);
    view.camera.updateMatrixWorld(true);
  };
  draw();
  /** Send a pointer event over the layout point (x, y, z). */
  const point = (type: string, x: number, y: number, z: number, init = {}): Event => {
    const at = layoutToThree(x, y, z);
    const ndc = new THREE.Vector3(at.x, at.y, at.z).project(view.camera);
    const event = Object.assign(new Event(type, { cancelable: true }), {
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
      clientX: ((ndc.x + 1) / 2) * SIZE,
      clientY: ((1 - ndc.y) / 2) * SIZE,
      ...init,
    });
    canvas.dispatchEvent(event);
    return event;
  };
  return { canvas, editor, view, draw, point };
}

beforeEach(() => {
  vi.stubGlobal('window', { devicePixelRatio: 1 });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('3D pointer events', () => {
  const high = makePlacedPiece('straight_long', { id: 'high', x: 0, y: 0, z: 64 });

  it('adds a piece to the selection with Ctrl or Cmd, without a drag', () => {
    const { editor, view, point } = setup(layoutOf(high));
    editor.toggleSelected.mockReturnValue(true);
    for (const mod of ['ctrlKey', 'metaKey']) {
      point('pointerdown', 20, 5, 76, { [mod]: true });
      expect(editor.toggleSelected).toHaveBeenLastCalledWith('high');
      expect(view.controls.enabled).toBe(false);
      point('pointerup', 20, 5, 76);
      expect(view.controls.enabled).toBe(true);
    }
    expect(editor.select).not.toHaveBeenCalled();
    expect(editor.beginDrag).not.toHaveBeenCalled();
  });

  it('drags an elevated piece in the plane it was grabbed in', () => {
    const { canvas, editor, view, point } = setup(layoutOf(high));
    point('pointerdown', 20, 5, 76);
    expect(editor.select).toHaveBeenCalledWith('high');
    const [id, x, y] = editor.beginDrag.mock.calls[0]!;
    expect([id, Math.round(x), Math.round(y)]).toEqual(['high', 20, 5]);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(1);
    expect(view.controls.enabled).toBe(false);

    point('pointermove', 60, -45, 76);
    const moved = editor.dragTo.mock.calls[0]!;
    expect(moved[1]).toBeCloseTo(60);
    expect(moved[2]).toBeCloseTo(-45);

    point('pointerup', 60, -45, 76);
    expect(editor.endDrag).toHaveBeenCalledTimes(1);
    expect(view.controls.enabled).toBe(true);
    point('pointermove', 0, 0, 76);
    expect(editor.dragTo).toHaveBeenCalledTimes(1);
  });

  it('grabs low track beside the pointer but not elevated track above it', () => {
    const low = makePlacedPiece('straight_long', { id: 'low', x: 0, y: 0 });
    const beside = setup(layoutOf(low));
    beside.point('pointerdown', 0, 24, 0);
    expect(beside.editor.beginDrag.mock.calls[0]![0]).toBe('low');

    // The table under the end of the deck, clear of its posts.
    const under = setup(layoutOf(high));
    under.point('pointerdown', 100, 0, 0);
    expect(under.editor.beginDrag).not.toHaveBeenCalled();
    expect(under.editor.select).toHaveBeenCalledWith(null);
  });

  it('leaves other buttons and shift to the camera', () => {
    const { editor, point } = setup(layoutOf(high));
    point('pointerdown', 20, 5, 76, { button: 2 });
    point('pointerdown', 20, 5, 76, { shiftKey: true });
    expect(editor.select).not.toHaveBeenCalled();
    expect(editor.placeObjectAt).not.toHaveBeenCalled();
  });

  it('stops placing on a right-click, without placing or moving the camera', () => {
    const { editor, view, point } = setup(layoutOf(high));
    editor.placingTypeId.mockReturnValue('straight_long');
    editor.stopPlacing.mockReturnValueOnce(true);
    point('pointerdown', 216, 0, 76, { button: 2 });
    expect(editor.stopPlacing).toHaveBeenCalledTimes(1);
    expect(editor.placeAt).not.toHaveBeenCalled();
    expect(editor.placeObjectAt).not.toHaveBeenCalled();
    expect(view.controls.enabled).toBe(false);
    expect(point('contextmenu', 216, 0, 76).defaultPrevented).toBe(true);
    point('pointerup', 216, 0, 76, { button: 2 });
    expect(view.controls.enabled).toBe(true);

    // With nothing being placed, the camera keeps the press.
    point('pointerdown', 216, 0, 76, { button: 2 });
    expect(view.controls.enabled).toBe(true);
  });

  it('places a piece at the height of the joint it snaps to', () => {
    const { editor, point } = setup(layoutOf(high));
    editor.placingTypeId.mockReturnValue('straight_long');
    editor.snapsAt.mockImplementation((_x, _y, z) => z === 64);
    point('pointermove', 216, 0, 76);
    point('pointerdown', 216, 0, 76);
    for (const call of [
      editor.hoverPlace.mock.calls[0]!,
      editor.placeAt.mock.calls[0]!,
    ]) {
      expect(call[0]).toBeCloseTo(216);
      expect(call[1]).toBeCloseTo(0);
      expect(call[2]).toBe(64);
    }
    expect(editor.beginDrag).not.toHaveBeenCalled();
  });

  it('places an object on the table before it looks for a wreck', () => {
    const { editor, point } = setup(layoutOf());
    editor.placeObjectAt.mockReturnValue(true);
    const event = point('pointerdown', 70, 40, 0);
    const [x, y] = editor.placeObjectAt.mock.calls[0]!;
    expect(x).toBeCloseTo(70);
    expect(y).toBeCloseTo(40);
    expect(event.defaultPrevented).toBe(true);
    expect(editor.rerailAt).not.toHaveBeenCalled();
    expect(editor.select).not.toHaveBeenCalled();
  });

  it('re-rails a wreck only when the pointer is on it', () => {
    const track = layoutOf(makePlacedPiece('straight_long', { id: 't', x: 0, y: 0 }));
    const train = createTrainOnLayout(track, undefined, 0)!;
    const wrecked = beginDerail(track, train);
    const { editor, view, point } = setup(track, [wrecked]);
    editor.rerailAt.mockReturnValue(true);
    point('pointerdown', 300, 300, 0);
    expect(editor.rerailAt).not.toHaveBeenCalled();

    const engine = view.scene.children
      .flatMap((root) => root.children)
      .find((child) => child.userData.wreckAt)!;
    const body = new THREE.Box3().setFromObject(engine).getCenter(new THREE.Vector3());
    point('pointerdown', body.x, -body.z, body.y);
    const { x, y } = engine.userData.wreckAt as { x: number; y: number };
    expect(editor.rerailAt).toHaveBeenCalledWith(x, y);
  });
});

describe('3D view resources', () => {
  it('reuses two ghost materials', () => {
    const { editor, view, draw } = setup(layoutOf());
    const seen = new Set<THREE.Material>();
    for (let step = 0; step < 6; step += 1) {
      const ghost = makePlacedPiece('straight_long', { id: 'ghost', x: step, y: 0 });
      editor.ghost.mockReturnValue(ghost);
      editor.snapOk.mockReturnValue(step % 2 === 0);
      draw();
      const body = view.scene.getObjectByName('ghost')!.children[0] as THREE.Mesh;
      seen.add(body.material as THREE.Material);
    }
    expect(seen.size).toBe(2);
  });

  it('shares one model between equal vehicles and keeps it when one goes', () => {
    const root = new THREE.Group();
    const spec = { trainId: 'a', kind: 'engine' as const, color: 1 };
    const [kept, dropped] = syncVehicleMeshes(root, [spec, { ...spec, trainId: 'b' }]);
    const model = (vehicle: THREE.Group) => vehicle.children[0] as THREE.Mesh;
    expect(model(dropped!).geometry).toBe(model(kept!).geometry);
    expect(model(dropped!).material).toBe(model(kept!).material);
    const wrong = vi.fn();
    model(kept!).geometry.addEventListener('dispose', wrong);
    (model(kept!).material as THREE.Material).addEventListener('dispose', wrong);
    syncVehicleMeshes(root, [spec]);
    expect(wrong).not.toHaveBeenCalled();
  });

  it('frees everything it drew and stops listening on dispose', () => {
    const layout = layoutOf(
      makePlacedPiece('straight_long', { id: 'high', x: 0, y: 0, z: 64 }),
      makePlacedPiece('buffer_stop', { id: 'end', x: 0, y: 200 }),
    );
    const train = createTrainOnLayout(layout, undefined, 0)!;
    const { editor, view, point, draw } = setup(layout, [train]);
    editor.ghost.mockReturnValue(
      makePlacedPiece('straight_long', { id: 'ghost', x: 0, y: 0 }),
    );
    draw();
    const pending = new Set<THREE.EventDispatcher<{ dispose: object }>>();
    view.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      pending.add(mesh.geometry).add(mesh.material);
    });
    expect(pending.size).toBeGreaterThan(10);
    for (const item of pending) {
      item.addEventListener('dispose', () => pending.delete(item));
    }
    view.dispose();
    expect(pending.size).toBe(0);
    expect(view.renderer.dispose).toHaveBeenCalled();
    point('pointerdown', 20, 5, 76);
    point('pointermove', 20, 5, 76);
    expect(point('contextmenu', 0, 0, 0).defaultPrevented).toBe(false);
    expect(editor.select).not.toHaveBeenCalled();
    expect(editor.placeObjectAt).not.toHaveBeenCalled();
  });
});

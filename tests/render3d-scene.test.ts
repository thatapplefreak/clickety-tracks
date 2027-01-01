import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { buildBridgeLayout, buildOvalLayout } from '../src/layout/samples';
import type { Layout } from '../src/layout/types';
import { clampTarget, fitCamera, layoutPoints } from '../src/render3d/camera';
import { paintMaterial, selectMaterial } from '../src/render3d/materials';
import { TrackView3D } from '../src/render3d/view';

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

const FOV = 36;

/** Largest distance of any point from the middle of the screen. 1 is the edge. */
function spread(camera: THREE.PerspectiveCamera, points: THREE.Vector3[]): number {
  camera.updateMatrixWorld(true);
  return Math.max(
    ...points.flatMap((point) => {
      const { x, y } = point.clone().project(camera);
      return [Math.abs(x), Math.abs(y)];
    }),
  );
}

describe('fitting the 3D camera', () => {
  const fitted = (layout: Layout, aspect: number) => {
    const points = layoutPoints(layout);
    const { position, target } = fitCamera(points, FOV, aspect);
    const camera = new THREE.PerspectiveCamera(FOV, aspect, 10, 20000);
    camera.position.copy(position);
    camera.lookAt(target);
    return { spread: spread(camera, points), distance: position.distanceTo(target) };
  };

  it.each([
    ['oval', buildOvalLayout()],
    ['bridge', buildBridgeLayout()],
    ['empty table', emptyLayout('Empty')],
  ])('shows all of the %s in any window shape', (_name, layout) => {
    for (const aspect of [0.45, 1, 1.6, 2.6]) {
      const view = fitted(layout, aspect);
      expect(view.spread).toBeLessThan(0.95);
      expect(view.spread).toBeGreaterThan(0.6);
    }
  });

  it('moves back for a narrow window', () => {
    const layout = buildOvalLayout();
    expect(fitted(layout, 0.5).distance).toBeGreaterThan(
      fitted(layout, 1.5).distance * 1.5,
    );
  });

  it('includes table objects', () => {
    const layout = buildOvalLayout();
    const far = placeObject(layout, 'station', 560, 360);
    expect(fitted(far, 1.4).distance).toBeGreaterThan(fitted(layout, 1.4).distance);
  });

  it('keeps the orbit target on the table', () => {
    const table = { widthMm: 1200, depthMm: 800 };
    expect(clampTarget(new THREE.Vector3(900, -50, -700), table).toArray()).toEqual([
      600, 0, -400,
    ]);
    expect(clampTarget(new THREE.Vector3(10, 12, 20), table).toArray()).toEqual([
      10, 12, 20,
    ]);
  });
});

describe('3D view', () => {
  class FakeCanvas extends EventTarget {
    readonly style = {};
    clientWidth = 1200;
    clientHeight = 800;
    readonly ownerDocument = new EventTarget();
    getRootNode(): EventTarget {
      return this.ownerDocument;
    }
  }
  const layout = buildOvalLayout();
  let canvas: FakeCanvas;
  let view: TrackView3D;

  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    canvas = new FakeCanvas();
    view = new TrackView3D(canvas as unknown as HTMLCanvasElement);
    view.render(layout, []);
  });
  afterEach(() => {
    view.dispose();
    vi.unstubAllGlobals();
  });

  function resizeTo(width: number, height: number): void {
    canvas.clientWidth = width;
    canvas.clientHeight = height;
    view.resize();
  }

  it('fits the layout again when the window changes shape', () => {
    const points = layoutPoints(layout);
    resizeTo(420, 800);
    expect(view.camera.aspect).toBeCloseTo(420 / 800);
    expect(spread(view.camera, points)).toBeLessThan(0.95);
    const narrow = view.camera.position.length();
    resizeTo(1200, 800);
    expect(view.camera.position.length()).toBeLessThan(narrow);
  });

  it('keeps a view the user has moved, until the next fit', () => {
    view.camera.position.x += 90;
    view.render(layout, []);
    const moved = view.camera.position.clone();
    resizeTo(420, 800);
    expect(view.camera.position.distanceTo(moved)).toBeLessThan(0.01);
    expect(view.camera.aspect).toBeCloseTo(420 / 800);
    view.fitLayout(layout);
    resizeTo(1200, 800);
    expect(view.camera.position.distanceTo(moved)).toBeGreaterThan(1);
  });

  it('keeps its shape while it is hidden', () => {
    resizeTo(0, 0);
    expect(view.camera.aspect).toBeCloseTo(1.5);
  });

  it('never lets the camera under the table', () => {
    view.controls.target.set(5000, -900, 5000);
    view.camera.position.set(5000, -2000, 5400);
    for (let i = 0; i < 5; i += 1) view.render(layout, []);
    expect(view.controls.target.x).toBeCloseTo(layout.table.widthMm / 2);
    expect(view.controls.target.y).toBeCloseTo(0);
    expect(view.camera.position.y).toBeGreaterThan(0);
  });

  it('colours all of a selected piece and a ghost, pegs included', () => {
    const count = (material: THREE.Material): number => {
      let meshes = 0;
      view.scene.traverseVisible((node) => {
        if (!(node instanceof THREE.Mesh) || node.material !== material) return;
        meshes += node instanceof THREE.InstancedMesh ? node.count : 1;
      });
      return meshes;
    };
    const straight = makePlacedPiece('straight_long', { id: 'one', x: 0, y: 0 });
    const single = { ...emptyLayout('One'), pieces: [straight] };
    view.render(single, []);
    expect(count(selectMaterial)).toBe(0);
    const plain = count(paintMaterial);
    view.render(single, [], { selectedId: 'one' });
    // Body, peg, its neck, and the socket.
    expect(count(selectMaterial)).toBe(4);
    expect(count(paintMaterial)).toBe(plain - 4);

    view.render(single, [], { ghost: { ...straight, id: 'ghost', y: 90 } });
    expect(count(selectMaterial)).toBe(0);
    expect(count(paintMaterial)).toBe(plain);
  });

  it('draws 150 pieces in few calls and reuses models between edits', () => {
    const types = ['straight_long', 'curve_large', 'switch_left', 'bridge_arch'];
    const pieces = Array.from({ length: 150 }, (_, i) =>
      makePlacedPiece(types[i % types.length]!, { x: i * 300, y: 0 }),
    );
    const big = { ...emptyLayout('Big'), pieces };
    const drawn = (): THREE.Mesh[] => {
      const meshes: THREE.Mesh[] = [];
      view.scene.traverseVisible((node) => {
        if (node instanceof THREE.Mesh) meshes.push(node);
      });
      return meshes;
    };
    view.render(big, []);
    const before = drawn();
    expect(before.length).toBeLessThan(25);
    const moved = [{ ...pieces[0]!, y: 40 }, ...pieces.slice(1)];
    view.render({ ...big, pieces: moved }, []);
    const shapes = (meshes: THREE.Mesh[]) => new Set(meshes.map((mesh) => mesh.geometry));
    expect(shapes(drawn())).toEqual(shapes(before));
  });
});

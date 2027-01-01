import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { buildBridgeLayout, buildOvalLayout } from '../src/layout/samples';
import type { Layout } from '../src/layout/types';
import { createTrainOnLayout } from '../src/train/follower';
import { clampTarget, fitCamera, layoutPoints } from '../src/render3d/camera';
import { paintMaterial, selectMaterial } from '../src/render3d/materials';
import { layoutToThree } from '../src/render3d/coords';
import { TRACK_HEIGHT_MM } from '../src/catalog/dimensions';
import { TrackView3D, type TrackView3DEditor } from '../src/render3d/view';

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

  it('keeps the orbit target over the table', () => {
    const table = new THREE.Box3(
      new THREE.Vector3(-600, 0, -400),
      new THREE.Vector3(600, 0, 400),
    );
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
    setPointerCapture = vi.fn();
    releasePointerCapture = vi.fn();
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

  /** Drag with the right mouse button, which pans, and let the view come to rest. */
  function pan(dx: number, dy: number): void {
    const fire = (target: EventTarget, type: string, x: number, y: number): void => {
      const at = { clientX: x, clientY: y, pageX: x, pageY: y };
      const pointer = { pointerId: 1, pointerType: 'mouse', button: 2 };
      target.dispatchEvent(Object.assign(new Event(type), at, pointer));
    };
    fire(canvas, 'pointerdown', 600, 400);
    fire(canvas.ownerDocument, 'pointermove', 600 + dx, 400 + dy);
    fire(canvas.ownerDocument, 'pointerup', 600 + dx, 400 + dy);
    settle(layout);
  }

  /** Turn the wheel until the view is as far away as it may go. */
  function zoomOut(shown: Layout): void {
    for (let i = 0; i < 120; i += 1) {
      const wheel = { deltaY: 400, deltaMode: 0, clientX: 600, clientY: 400 };
      canvas.dispatchEvent(Object.assign(new Event('wheel'), wheel));
    }
    settle(shown);
  }

  function settle(shown: Layout): void {
    for (let i = 0; i < 150; i += 1) view.render(shown, []);
  }

  const withTable = (widthMm: number, depthMm: number): Layout => ({
    ...layout,
    table: { ...layout.table, widthMm, depthMm },
  });

  function tableCorners({ table }: Layout): THREE.Vector3[] {
    return [-1, 1].flatMap((x) =>
      [-1, 1].map(
        (z) => new THREE.Vector3((x * table.widthMm) / 2, 0, (z * table.depthMm) / 2),
      ),
    );
  }

  /** Depth of the farthest point in front of the camera. */
  function depthOf(points: THREE.Vector3[]): number {
    view.camera.updateMatrixWorld(true);
    const inverse = view.camera.matrixWorldInverse;
    return Math.max(...points.map((point) => -point.clone().applyMatrix4(inverse).z));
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
    const fitted = view.camera.position.clone();
    pan(60, 0);
    expect(view.camera.position.distanceTo(fitted)).toBeGreaterThan(20);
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

  it('lets the user see all of a table that grew, and takes that back on undo', () => {
    const before = view.controls.maxDistance;
    const large = withTable(4000, 4000);
    view.render(large, []);
    const fit = fitCamera(tableCorners(large), FOV, 1.5);
    expect(view.controls.maxDistance).toBeGreaterThan(
      fit.position.distanceTo(fit.target),
    );
    zoomOut(large);
    expect(spread(view.camera, tableCorners(large))).toBeLessThan(1);

    settle(layout);
    expect(view.controls.maxDistance).toBeCloseTo(before);
    expect(view.camera.position.distanceTo(view.controls.target)).toBeLessThan(
      before + 1,
    );
  });

  it('updates the limits of a moved view when the window changes shape', () => {
    pan(60, 0);
    resizeTo(360, 800);
    zoomOut(layout);
    expect(spread(view.camera, tableCorners(layout))).toBeLessThan(1);
  });

  it.each([
    ['wide', 1200, 800],
    ['narrow', 360, 800],
  ])('never cuts off a large table in a %s window', (_name, width, height) => {
    const large = withTable(4000, 4000);
    resizeTo(width, height);
    view.render(large, []);
    zoomOut(large);
    const distance = view.camera.position.distanceTo(view.controls.target);
    expect(distance).toBeCloseTo(view.controls.maxDistance, 0);
    expect(view.camera.far).toBeGreaterThan(depthOf(tableCorners(large)));

    const fog = view.scene.fog as THREE.Fog;
    expect(fog.near).toBeGreaterThanOrEqual(distance - 1);
    expect(fog.far).toBeLessThanOrEqual(view.camera.far);
    const floor = view.scene.getObjectByName('floor')!.children[0]!;
    expect(floor.scale.x).toBeGreaterThan(view.camera.far);
  });

  it.each([
    [900, 0],
    [-900, 700],
  ])('fits a layout whose centre is off the table by %i, %i', (dx, dy) => {
    const pieces = layout.pieces.map((piece) => ({
      ...piece,
      x: piece.x + dx,
      y: piece.y + dy,
    }));
    const away = { ...layout, id: 'away', pieces };
    view.render(away, []);
    expect(spread(view.camera, layoutPoints(away))).toBeLessThan(0.95);
    const fitted = view.camera.position.clone();
    settle(away);
    expect(view.camera.position.distanceTo(fitted)).toBeLessThan(0.01);
  });

  it('draws shadows again only when something moved', () => {
    const { shadowMap } = view.renderer;
    expect(shadowMap.autoUpdate).toBe(false);
    const train = createTrainOnLayout(layout, undefined, 1)!;
    const redraws = (...args: Parameters<TrackView3D['render']>): boolean => {
      shadowMap.needsUpdate = false; // Three.js does this after each shadow pass.
      view.render(...args);
      return shadowMap.needsUpdate;
    };
    expect(redraws(layout, [])).toBe(false);
    expect(redraws(layout, [{ train }])).toBe(true);
    expect(redraws(layout, [{ train }])).toBe(false);
    const ahead = { ...train, distanceMm: train.distanceMm + 5 };
    expect(redraws(layout, [{ train: ahead }])).toBe(true);
    expect(redraws(layout, [])).toBe(true);

    const ghost = makePlacedPiece('straight_long', { x: 0, y: 0 });
    expect(redraws(layout, [], { ghost })).toBe(true);
    expect(redraws(layout, [], { ghost })).toBe(false);
    expect(redraws(layout, [])).toBe(true);
    const [first, ...rest] = layout.pieces;
    const edited = { ...layout, pieces: [{ ...first!, x: first!.x + 10 }, ...rest] };
    expect(redraws(edited, [])).toBe(true);

    expect(redraws(edited, [])).toBe(false);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(shadowMap.needsUpdate).toBe(true);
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

  it('selects and drags an object by its model, in front of the track it covers', () => {
    const calls: unknown[][] = [];
    const log =
      (name: string) =>
      (...args: unknown[]): void => {
        calls.push([name, ...args]);
      };
    const editor = {
      selectedId: () => null,
      placingTypeId: () => null,
      ghost: () => null,
      snapOk: () => false,
      select: log('select'),
      toggleSelected: () => false,
      beginDrag: log('beginDrag'),
      dragTo: log('dragTo'),
      endDrag: log('endDrag'),
      snapsAt: () => false,
      hoverPlace: log('hoverPlace'),
      placeAt: log('placeAt'),
      placeObjectAt: () => false,
      stopPlacing: () => false,
      rerailAt: () => false,
    } satisfies TrackView3DEditor;
    const target = Object.assign(new FakeCanvas(), {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }),
    });
    const edited = new TrackView3D(target as unknown as HTMLCanvasElement, editor);
    const scene = placeObject(
      {
        ...emptyLayout('One'),
        pieces: [makePlacedPiece('straight_long', { id: 'one', x: 0, y: 0 })],
      },
      'station',
      0,
      0,
    );
    const { id } = scene.objects[0]!;
    edited.render(scene, []);
    edited.camera.updateMatrixWorld(true);
    const fire = (type: string, x: number, y: number, z: number): void => {
      const at = layoutToThree(x, y, z);
      const ndc = new THREE.Vector3(at.x, at.y, at.z).project(edited.camera);
      target.dispatchEvent(
        Object.assign(new Event(type), {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          clientX: ((ndc.x + 1) / 2) * 1200,
          clientY: ((1 - ndc.y) / 2) * 800,
        }),
      );
    };
    fire('pointerdown', 0, 0, 20);
    expect(calls.map((call) => call.slice(0, 2))).toEqual([
      ['select', id],
      ['beginDrag', id],
    ]);
    fire('pointermove', 90, -40, 20);
    fire('pointerup', 90, -40, 20);
    expect(calls.slice(2).map((call) => call.slice(0, 2))).toEqual([
      ['dragTo', id],
      ['endDrag'],
    ]);
    calls.length = 0;
    fire('pointerdown', 95, 0, TRACK_HEIGHT_MM);
    fire('pointerup', 95, 0, TRACK_HEIGHT_MM);
    expect(calls[0]).toEqual(['select', 'one']);
    edited.dispose();
  });

  it('colours a selected object', () => {
    const scene = placeObject(emptyLayout('One'), 'tree', 0, 0);
    const chosen = () => {
      let meshes = 0;
      view.scene.traverseVisible((node) => {
        if (node instanceof THREE.Mesh && node.material === selectMaterial) meshes += 1;
      });
      return meshes;
    };
    view.render(scene, []);
    expect(chosen()).toBe(0);
    view.render(scene, [], { selectedId: scene.objects[0]!.id });
    expect(chosen()).toBe(1);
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

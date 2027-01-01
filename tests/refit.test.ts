import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackScene } from '../src/editor/scene';
import { emptyLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';

vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
    render(): void {}
  },
}));

// There is no canvas to draw text on here.
vi.mock('../src/editor/label', () => ({
  drawLabel: () => ({ widthMm: 40, heightMm: 12 }),
}));

const layout = {
  ...emptyLayout('Wide'),
  pieces: [-600, 0, 600].map((x) => makePlacedPiece('straight_long', { x, y: 0 })),
};

describe('2D fit when the canvas changes size', () => {
  const canvas = {
    clientWidth: 1200,
    clientHeight: 600,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: canvas.clientWidth,
      height: canvas.clientHeight,
    }),
  };
  let scene: TrackScene;

  function resizeTo(width: number, height: number): void {
    canvas.clientWidth = width;
    canvas.clientHeight = height;
    scene.refitOnResize(layout);
  }

  /** Millimetres of table from the left to the right of the canvas. */
  const viewWidth = () => scene.camera.right - scene.camera.left;

  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    canvas.clientWidth = 1200;
    canvas.clientHeight = 600;
    scene = new TrackScene(canvas as unknown as HTMLCanvasElement);
    scene.fitLayout(layout);
  });

  it('keeps the whole layout in view', () => {
    const before = viewWidth();
    expect(before).toBeGreaterThan(1416);
    resizeTo(400, 600);
    expect(viewWidth()).toBeCloseTo(before);
    resizeTo(1200, 600);
    expect(viewWidth()).toBeCloseTo(before);
  });

  it.each([
    ['pan', () => scene.panByPixels(30, 0)],
    ['zoom', () => scene.zoomAt(600, 300, 0.5)],
  ])('leaves the view alone after a %s, until the next fit', (_name, move) => {
    move();
    const { x } = scene.camera.position;
    const height = scene.camera.top - scene.camera.bottom;
    resizeTo(400, 600);
    expect(scene.camera.position.x).toBe(x);
    expect(scene.camera.top - scene.camera.bottom).toBe(height);

    scene.fitLayout(layout);
    const fitted = viewWidth();
    resizeTo(800, 600);
    expect(viewWidth()).toBeCloseTo(fitted);
  });

  it('does not count a press without movement as a pan', () => {
    const before = viewWidth();
    scene.panByPixels(0, 0);
    resizeTo(400, 600);
    expect(viewWidth()).toBeCloseTo(before);
  });

  it('waits for a size while hidden behind the 3D view', () => {
    const before = viewWidth();
    resizeTo(0, 0);
    resizeTo(400, 600);
    expect(viewWidth()).toBeCloseTo(before);
  });

  it('stays put when the size has not changed', () => {
    const before = viewWidth();
    scene.refitOnResize({ ...layout, pieces: layout.pieces.slice(0, 1) });
    expect(viewWidth()).toBeCloseTo(before);
  });
});

describe('the outline of a selected object in 2D', () => {
  const SELECT = 0x2f6fed;

  it.each([0, 20])('is over the hill and under its tree, with %i more trees', (more) => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      createElement: () => ({}),
    });
    const canvas = { clientWidth: 1200, clientHeight: 600 };
    const scene = new TrackScene(canvas as unknown as HTMLCanvasElement);
    let hilly = placeObject(emptyLayout('Hill'), 'hill', 0, 0);
    for (let i = 0; i <= more; i += 1) hilly = placeObject(hilly, 'tree', 0, 0);
    const tree = hilly.objects[1]!;
    scene.render(hilly, [tree.id], null, false, []);

    const meshes: THREE.Mesh[] = [];
    scene.scene.traverse((item) => {
      if (item instanceof THREE.Mesh) meshes.push(item);
    });
    const outline = meshes.find(
      ({ material }) =>
        material instanceof THREE.MeshBasicMaterial && material.color.getHex() === SELECT,
    )!;
    const body = meshes.find(
      (item) => item !== outline && item.parent === outline.parent,
    )!;
    const behind = meshes
      .filter((item) => item.position.z >= 0.6 && item.position.z < body.position.z)
      .filter((item) => item !== outline);
    expect(behind.length).toBeGreaterThan(0);
    expect(outline.position.z).toBeLessThan(body.position.z);
    for (const item of behind) {
      expect(outline.position.z).toBeGreaterThan(item.position.z);
    }
  });
});

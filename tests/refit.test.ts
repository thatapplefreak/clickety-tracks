import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackScene } from '../src/editor/scene';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';

vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
  },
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

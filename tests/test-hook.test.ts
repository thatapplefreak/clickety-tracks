// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startApp } from '../src/editor/app';
import type { EditorRuntime } from '../src/editor/runtime';
import { createTestHook } from '../src/editor/test-hook';
import { rebuildConnections } from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { TrainState } from '../src/layout/types';
import { createTrainOnLayout } from '../src/train/follower';
import { beginDerail } from '../src/train/wreck';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});
vi.mock('../src/editor/scene3d', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene3D: createFakeEditorScene().TrackScene3D };
});

function fakeApp() {
  const pieces = [makePlacedPiece('straight_long', { id: 'track', x: 0, y: 0 })];
  const layout = {
    ...emptyLayout('Test'),
    pieces,
    connections: rebuildConnections(pieces),
  };
  const canvas = {
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 200 }),
  };
  const flat = new THREE.OrthographicCamera(-200, 200, 100, -100, 0.1, 100);
  flat.position.set(0, 0, 20);
  flat.updateMatrixWorld(true);
  const deep = new THREE.PerspectiveCamera(46, 2, 2, 12000);
  deep.position.set(0, 64, 500);
  deep.lookAt(0, 64, 0);
  deep.updateMatrixWorld(true);
  const app = {
    view3d: false,
    layout: () => layout,
    trains: [createTrainOnLayout(layout, undefined, 0)!] as TrainState[],
    ui: { canvas, canvas3d: canvas },
    scene: { camera: flat },
    scene3d: { camera: deep } as { camera: THREE.Camera } | null,
  };
  return { app, hook: createTestHook(app as unknown as EditorRuntime) };
}

describe('test hook', () => {
  it('returns a copy of the layout', () => {
    const { app, hook } = fakeApp();
    const copy = hook.layout();
    expect(copy).toEqual(app.layout());
    copy.pieces.length = 0;
    expect(app.layout().pieces).toHaveLength(1);
  });

  it('follows a train from the track into a wreck', () => {
    const { app, hook } = fakeApp();
    const train = app.trains[0]!;
    expect(hook.trains()).toMatchObject([
      { id: train.id, pieceId: 'track', motion: 'running', position: { y: 0 } },
    ]);
    const wrecked = beginDerail(app.layout(), train);
    app.trains = [wrecked];
    const { x, y, z } = wrecked.wreck![0]!;
    expect(hook.trains()).toMatchObject([{ motion: 'derailing', position: { x, y, z } }]);
  });

  it('converts layout points to page points in the view now showing', () => {
    const { app, hook } = fakeApp();
    expect(hook.worldToScreen(0, 0)).toEqual({ x: 300, y: 150 });
    const flat = hook.worldToScreen(100, 50);
    expect(flat.x).toBeCloseTo(400);
    expect(flat.y).toBeCloseTo(100);

    app.view3d = true;
    const level = hook.worldToScreen(0, 0, 64);
    expect(level.x).toBeCloseTo(300);
    expect(level.y).toBeCloseTo(150);
    expect(hook.worldToScreen(0, 0, 0).y).toBeGreaterThan(level.y);

    app.scene3d = null;
    expect(() => hook.worldToScreen(0, 0)).toThrow('still loading');
  });
});

describe('exposing the hook', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    delete window.__trainTable;
  });

  async function start(dev: boolean): Promise<void> {
    vi.stubEnv('DEV', dev);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    await startApp(document.createElement('div'));
  }

  it('is there in dev', async () => {
    await start(true);
    expect(window.__trainTable!.layout().pieces.length).toBeGreaterThan(0);
  });

  it('is not there in a production build', async () => {
    await start(false);
    expect(window.__trainTable).toBeUndefined();
  });
});

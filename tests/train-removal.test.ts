// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deletePiece } from '../src/commands/workspace';
import { EditorRuntime } from '../src/editor/runtime';
import { createTestHook } from '../src/editor/test-hook';
import { TRAIN_COLORS, TrainColors } from '../src/editor/train-colors';
import { parseWorkspace } from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';
import { createTrainsOnLayout } from '../src/train/follower';
import { DEFAULT_PREFS, savePrefs } from '../src/ui/prefs';

// WebGL is not available here. Both scenes and the editor are the real thing.
vi.mock('three', async (original) => ({
  ...(await original<typeof THREE>()),
  WebGLRenderer: class {
    shadowMap = {};
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
    render(): void {}
    dispose(): void {}
  },
}));

// Nor is a 2D canvas to write the labels on.
vi.mock('../src/editor/label', () => ({
  drawLabel: () => ({ widthMm: 10, heightMm: 5 }),
}));

let app: EditorRuntime;
let frames: FrameRequestCallback[] = [];
let clock = 0;

function runFrames(count = 1): void {
  for (let i = 0; i < count; i += 1) {
    clock += 50;
    for (const frame of frames.splice(0)) frame(clock);
  }
}

function click(action: string, trainId?: string): void {
  const train = trainId ? `[data-train="${trainId}"]` : '';
  const button = app.root.querySelector<HTMLElement>(`[data-action="${action}"]${train}`);
  if (!button) throw new Error(`Missing ${action}`);
  button.click();
}

const vehicles3d = () => createTestHook(app).vehicles3d()!;
const roots = () => ({
  flat: (app.scene as unknown as { trainRoot: THREE.Group }).trainRoot,
  deep: (app.scene3d as unknown as { trainRoot: THREE.Group }).trainRoot,
});

/** Draw both views and check that each shows the listed trains, with every car. */
function expectInSync(trainCount: number): void {
  const defs = app.layout().trains;
  expect(defs).toHaveLength(trainCount);
  expect(app.trains.map((train) => train.id)).toEqual(defs.map((def) => def.id));
  const expected = defs.flatMap((def) =>
    def.cars.map((car) => ({ trainId: def.id, kind: car.kind })),
  );
  app.setView(true);
  runFrames();
  expect(vehicles3d()).toEqual(expected);
  app.setView(false);
  runFrames();
  expect(roots().flat.children.length > 0).toBe(trainCount > 0);
  app.setView(true);
  runFrames();
  expect(vehicles3d()).toEqual(expected);
}

beforeEach(async () => {
  localStorage.clear();
  savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
  frames = [];
  clock = performance.now();
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) =>
    frames.push(frame),
  );
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  app = await EditorRuntime.create(root);
  app.start();
  app.setView(true);
  await vi.waitFor(() => expect(app.scene3d).not.toBeNull());
  app.playing = false;
});

afterEach(() => {
  app.scene3d?.dispose();
  vi.unstubAllGlobals();
});

describe('removing trains', () => {
  it('takes each one out of both views, down to none', () => {
    click('add-train');
    expectInSync(3);
    for (const left of [2, 1, 0]) {
      const { id } = app.layout().trains[0]!;
      click('remove-train', id);
      expectInSync(left);
      expect(vehicles3d().some((vehicle) => vehicle.trainId === id)).toBe(false);
    }
    app.playing = true;
    runFrames(5);
    expectInSync(0);
    click('add-train');
    expectInSync(1);
  });

  it('follows undo and redo', async () => {
    click('remove-train');
    click('remove-train');
    expectInSync(0);
    await app.applyUndo();
    expectInSync(1);
    await app.applyUndo();
    expectInSync(2);
    await app.applyRedo();
    await app.applyRedo();
    expectInSync(0);
  });

  it('clears a derailed train for good', async () => {
    const train = app.trains[0]!;
    await app.commit(deletePiece(app.workspace, train.pieceId));
    app.playing = true;
    runFrames(40);
    expect(app.trains[0]!.motion).toBe('toppled');
    expect(vehicles3d().some((vehicle) => vehicle.trainId === train.id)).toBe(true);
    click('remove-train', train.id);
    runFrames(3);
    expect(vehicles3d().some((vehicle) => vehicle.trainId === train.id)).toBe(false);
    app.playing = false;
    expectInSync(1);
  });

  it('stays empty when other edits, layouts or a saved file are loaded', async () => {
    click('remove-train');
    click('remove-train');
    await app.commit(deletePiece(app.workspace, app.layout().pieces[0]!.id));
    expectInSync(0);
    const emptied = app.layout().id;
    const text = JSON.stringify(app.workspace);

    click('add-layout');
    expect(app.layout().id).not.toBe(emptied);
    runFrames();
    expect(vehicles3d()).toEqual([]);
    await app.switchLayout(emptied);
    expectInSync(0);
    await app.commit(parseWorkspace(JSON.parse(text) as unknown, text.length), true);
    expectInSync(0);
    click('rerail');
    expectInSync(0);
  });

  it('spawns no train for a layout that lists none', () => {
    expect(createTrainsOnLayout({ ...buildOvalLayout(), trains: [] })).toEqual([]);
  });
});

describe('train colours', () => {
  const stamps = (id: string) =>
    roots()
      .deep.children.map((child) => String(child.userData.stamp))
      .filter((stamp) => stamp.startsWith(`${id}:engine`));

  it('leaves the other trains their own colour when one is removed', async () => {
    runFrames();
    const [first, second] = app.layout().trains;
    const before = [stamps(first!.id), stamps(second!.id)];
    expect(before.map((list) => list.length)).toEqual([1, 1]);
    click('remove-train', first!.id);
    runFrames();
    expect(stamps(second!.id)).toEqual(before[1]);
    await app.applyUndo();
    runFrames();
    expect([stamps(first!.id), stamps(second!.id)]).toEqual(before);
  });

  it('goes by the name, then the first colour not in use', () => {
    const colors = new TrainColors();
    const defs = [
      { id: 'x', name: 'Train 3' },
      { id: 'g', name: 'Green train' },
    ];
    const [blue, green, amber] = TRAIN_COLORS;
    expect(colors.assign(['x', 'g'], defs)).toEqual([blue, green]);
    expect(colors.assign(['g', 'y'], defs)).toEqual([green, blue]);
    expect(colors.assign(['g', 'y', 'z'], defs)).toEqual([green, blue, amber]);
  });

  it('still colours more trains than there are colours', () => {
    const ids = Array.from({ length: 8 }, (_, index) => `t${index}`);
    const colors = new TrainColors().assign(ids, []);
    expect(new Set(colors.slice(0, 6)).size).toBe(6);
    for (const color of colors) expect(TRAIN_COLORS).toContain(color);
  });
});

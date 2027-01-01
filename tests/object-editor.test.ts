// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceLayout } from '../src/commands/workspace';
import { EditorRuntime } from '../src/editor/runtime';
import { emptyLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { DEFAULT_PREFS, savePrefs } from '../src/ui/prefs';

// WebGL is not available here. One screen pixel is one millimetre.
vi.mock('../src/editor/scene', () => ({
  TrackScene: class {
    fitLayout(): void {}
    refitOnResize(): void {}
    resize(): void {}
    render(): void {}
    panByPixels(): void {}
    zoomAt(): void {}
    screenToWorld(x: number, y: number) {
      return { x, y };
    }
  },
}));
vi.mock('../src/editor/scene3d', () => ({
  TrackScene3D: class {
    fitLayout(): void {}
    resize(): void {}
    render(): void {}
  },
}));

let app: EditorRuntime;
let station: string;

const objects = () => app.layout().objects;
const button = (action: string) =>
  app.root.querySelector<HTMLButtonElement>(`[data-inspector] [data-action="${action}"]`);
const press = (key: string, extra: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key, ...extra }));
const pointer = (type: string, x: number, y: number, pointerId = 1) =>
  app.ui.canvas.dispatchEvent(
    new PointerEvent(type, { pointerId, clientX: x, clientY: y, bubbles: true }),
  );
function click(x: number, y: number): void {
  pointer('pointerdown', x, y);
  pointer('pointerup', x, y);
}

beforeEach(async () => {
  localStorage.clear();
  savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  app = await EditorRuntime.create(root);
  app.start();
  app.ui.canvas.setPointerCapture = () => undefined;
  const track = {
    ...emptyLayout('Test'),
    pieces: [makePlacedPiece('straight_long', { id: 'track', x: 0, y: 0 })],
  };
  const layout = placeObject(track, 'station', 0, 30);
  station = layout.objects[0]!.id;
  await app.commit(replaceLayout(app.workspace, layout), true);
  app.selectedId = null;
  app.drawUi();
});

describe('a table object in the editor', () => {
  it('is selected by a click, before the track under it', () => {
    click(0, 10);
    expect(app.selectedId).toBe(station);
    expect(app.root.querySelector('[data-inspector]')!.textContent).toContain('Station');
    expect(app.root.textContent).toContain('Selected object');
    expect(app.history.canUndo).toBe(false);
    click(90, 0);
    expect(app.selectedId).toBe('track');
    expect(app.root.textContent).toContain('Selected piece');
    click(0, 300);
    expect(app.selectedId).toBeNull();
  });

  it('moves with a drag that one undo takes back', async () => {
    pointer('pointerdown', 10, 30);
    pointer('pointermove', 60, 90);
    pointer('pointermove', 110, 130);
    pointer('pointerup', 110, 130);
    expect(objects()[0]).toMatchObject({ id: station, x: 100, y: 130 });
    await app.applyUndo();
    expect(objects()[0]).toMatchObject({ x: 0, y: 30 });
    expect(app.history.canUndo).toBe(false);
    await app.applyRedo();
    expect(objects()[0]).toMatchObject({ x: 100, y: 130 });
  });

  it('turns, copies, and goes with the keyboard, each one undo step', async () => {
    click(0, 30);
    press('r');
    expect(objects()[0]!.rotation).toBeCloseTo(Math.PI / 4);
    press('d');
    expect(objects()).toHaveLength(2);
    const copy = objects()[1]!;
    expect(app.selectedId).toBe(copy.id);
    press('Delete');
    expect(objects().map((item) => item.id)).toEqual([station]);
    // Nothing is selected now, so pressing it again must not delete the track.
    expect(app.selectedId).toBeNull();
    press('Backspace');
    expect(app.layout().pieces).toHaveLength(1);

    await app.applyUndo();
    expect(objects()).toHaveLength(2);
    await app.applyUndo();
    expect(objects()).toHaveLength(1);
    await app.applyUndo();
    expect(objects()[0]!.rotation).toBe(0);
    expect(app.history.canUndo).toBe(false);
  });

  it('has the same edits as buttons in the inspector', () => {
    click(0, 30);
    expect(button('flip')).toBeNull();
    button('rotate')!.click();
    expect(objects()[0]!.rotation).toBeCloseTo(Math.PI / 4);
    button('duplicate-object')!.click();
    expect(objects()).toHaveLength(2);
    button('delete')!.click();
    expect(objects()).toHaveLength(1);
    expect(button('delete')).toBeNull();
  });

  it('turns with two fingers and settles on a step', async () => {
    click(0, 30);
    pointer('pointerdown', 0, 200, 1);
    app.selectedId = station;
    pointer('pointerdown', 100, 200, 2);
    for (const y of [220, 250, 290]) pointer('pointermove', 100, y, 2);
    pointer('pointerup', 100, 290, 2);
    pointer('pointerup', 0, 200, 1);
    expect(objects()[0]!.rotation).toBeCloseTo(Math.PI / 4);
    await app.applyUndo();
    expect(objects()[0]!.rotation).toBe(0);
    expect(app.history.canUndo).toBe(false);
  });

  it('is selected when it is placed, and shows which one is being placed', () => {
    const tree = app.root.querySelector<HTMLButtonElement>('[data-object="tree"]')!;
    tree.click();
    expect(tree.getAttribute('aria-pressed')).toBe('true');
    click(200, 200);
    expect(objects().at(-1)).toMatchObject({ name: 'Tree', x: 200, y: 200 });
    expect(app.selectedId).toBe(objects().at(-1)!.id);
    press('Escape');
    expect(tree.getAttribute('aria-pressed')).toBe('false');
  });

  it('leaves Ctrl+D to the browser', () => {
    click(0, 30);
    press('d', { ctrlKey: true });
    expect(objects()).toHaveLength(1);
  });
});

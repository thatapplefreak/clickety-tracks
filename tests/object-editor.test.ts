// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placePiece, replaceLayout } from '../src/commands/workspace';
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

  it('leaves nothing selected after a later edit, so Delete takes no track', async () => {
    click(0, 30);
    press('Delete');
    await app.commit(app.workspace);
    expect(app.selectedId).toBeNull();
    press('Delete');
    expect(app.layout().pieces).toHaveLength(1);

    // Undo can take away the selected object too.
    await app.applyUndo();
    click(0, 30);
    press('d');
    await app.applyUndo();
    await app.commit(app.workspace);
    expect(app.selectedId).toBeNull();
  });

  it('shows a placed piece in the inspector when nothing was selected', async () => {
    app.root.querySelector<HTMLButtonElement>('[data-type="straight_long"]')!.click();
    click(300, 300);
    await Promise.resolve();
    expect(app.selectedId).toBe(app.layout().pieces.at(-1)!.id);
    expect(app.root.textContent).toContain('Selected piece');
  });

  it('makes one copy while D is held', async () => {
    click(0, 30);
    press('d');
    for (let i = 0; i < 45; i += 1) press('d', { repeat: true });
    expect(objects()).toHaveLength(2);
    await app.applyUndo();
    expect(objects()).toHaveLength(1);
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
    pointer('pointerdown', 100, 200, 2);
    for (const y of [220, 250, 290]) pointer('pointermove', 100, y, 2);
    pointer('pointerup', 100, 290, 2);
    pointer('pointerup', 0, 200, 1);
    expect(objects()[0]!.rotation).toBeCloseTo(Math.PI / 4);
    await app.applyUndo();
    expect(objects()[0]!.rotation).toBe(0);
    expect(app.history.canUndo).toBe(false);
    expect(app.selectedId).toBe(station);
  });

  it('clears the selection when a press on empty table ends, also after a pan', () => {
    click(0, 30);
    pointer('pointerdown', 0, 300);
    expect(app.selectedId).toBe(station);
    pointer('pointermove', 60, 300);
    pointer('pointerup', 60, 300);
    expect(app.selectedId).toBeNull();
    expect(app.root.textContent).not.toContain('Selected object');

    click(0, 30);
    pointer('pointerdown', 0, 300);
    pointer('pointercancel', 0, 300);
    expect(app.selectedId).toBe(station);
  });

  it.each([
    ['object', 10, 30],
    ['piece', 90, 0],
  ])('undoes a drag that became a twist in one step: %s', async (_kind, x, y) => {
    const before = app.layout();
    pointer('pointerdown', x, y, 1);
    pointer('pointermove', x + 100, y + 100, 1);
    pointer('pointerdown', x + 200, y + 100, 2);
    for (const dy of [120, 150, 190]) pointer('pointermove', x + 200, y + dy, 2);
    pointer('pointerup', x + 200, y + 190, 2);
    pointer('pointerup', x + 100, y + 100, 1);
    const item = [...app.layout().pieces, ...objects()].find(
      (other) => other.id === app.selectedId,
    )!;
    expect(item.rotation).toBeCloseTo(Math.PI / 4);
    expect(item.x).toBeCloseTo(100);
    await app.applyUndo();
    expect(app.layout().pieces).toEqual(before.pieces);
    expect(objects()).toEqual(before.objects);
    expect(app.history.canUndo).toBe(false);
  });

  it.each([
    ['object', 0, 30],
    ['piece', 90, 0],
  ])('adds up a slow two-finger twist: %s', async (_kind, x, y) => {
    const before = app.layout();
    click(x, y);
    pointer('pointerdown', 0, 200, 1);
    pointer('pointerdown', 100, 200, 2);
    // Each event turns less than 0.02 radians.
    for (let dy = 1; dy <= 90; dy += 1) pointer('pointermove', 100, 200 + dy, 2);
    pointer('pointerup', 100, 290, 2);
    pointer('pointerup', 0, 200, 1);
    const item = [...app.layout().pieces, ...objects()].find(
      (other) => other.id === app.selectedId,
    )!;
    expect(item.rotation).toBeCloseTo(Math.PI / 4);
    await app.applyUndo();
    expect(app.layout().pieces).toEqual(before.pieces);
    expect(objects()).toEqual(before.objects);
    expect(app.history.canUndo).toBe(false);
  });

  it.each([
    ['object', 0, 30],
    ['piece', 90, 0],
  ])('does not twist when two resting fingers jitter: %s', async (_kind, x, y) => {
    // Off the 45 degree steps, so that an accidental twist would snap it.
    await app.commit(
      replaceLayout(app.workspace, {
        ...app.layout(),
        pieces: app.layout().pieces.map((item) => ({ ...item, rotation: 0.1 })),
        objects: objects().map((item) => ({ ...item, rotation: 0.1 })),
      }),
    );
    const before = app.layout();
    click(x, y);
    expect(app.selectedId).not.toBeNull();
    pointer('pointerdown', 0, 200, 1);
    pointer('pointerdown', 100, 200, 2);
    for (let i = 0; i < 20; i += 1) {
      for (const dy of [1, 2, 3, 1, -1, -3, 0]) pointer('pointermove', 100, 200 + dy, 2);
    }
    pointer('pointerup', 100, 200, 2);
    pointer('pointerup', 0, 200, 1);
    expect(app.layout().pieces).toEqual(before.pieces);
    expect(objects()).toEqual(before.objects);
    expect(app.history.canUndo).toBe(false);
  });

  it('keeps the angle and saves the move when a drag becomes a zoom', async () => {
    await app.commit(
      replaceLayout(app.workspace, {
        ...app.layout(),
        pieces: [
          makePlacedPiece('straight_long', { id: 'track', x: 0, y: 0, rotation: 0.3 }),
        ],
        objects: [],
      }),
    );
    const save = vi.spyOn(app, 'persist');
    pointer('pointerdown', 0, 0, 1);
    pointer('pointermove', 100, 100, 1);
    pointer('pointerdown', 200, 100, 2);
    pointer('pointermove', 260, 100, 2);
    pointer('pointerup', 260, 100, 2);
    pointer('pointerup', 100, 100, 1);
    expect(app.layout().pieces[0]).toMatchObject({ x: 100, y: 100, rotation: 0.3 });
    expect(save).toHaveBeenCalledTimes(1);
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

  it('leaves nothing selected after a piece goes, so Delete takes one piece', async () => {
    const pieces = ['one', 'two', 'three'].map((id, index) =>
      makePlacedPiece('straight_long', { id, x: 0, y: 200 + index * 100 }),
    );
    await app.commit(replaceLayout(app.workspace, { ...app.layout(), pieces }));
    click(0, 300);
    expect(app.selectedId).toBe('two');
    press('Delete');
    for (let i = 0; i < 5; i += 1) press('Delete', { repeat: true });
    press('Backspace');
    expect(app.layout().pieces.map((piece) => piece.id)).toEqual(['one', 'three']);
    expect(app.selectedId).toBeNull();

    click(0, 200);
    button('delete')!.click();
    expect(app.selectedId).toBeNull();
    expect(button('delete')).toBeNull();
    expect(app.layout().pieces.map((piece) => piece.id)).toEqual(['three']);
  });

  it('leaves joints alone when it is dropped on them', async () => {
    await app.commit(placePiece(app.workspace, 'straight_long', 216, 0));
    const { pieces, connections } = app.layout();
    expect(connections).toHaveLength(1);
    pointer('pointerdown', 0, 40);
    pointer('pointermove', 60, 40);
    pointer('pointermove', 108, 10);
    pointer('pointerup', 108, 10);
    expect(objects()[0]).toMatchObject({ x: 108, y: 0 });
    expect(app.layout().pieces).toEqual(pieces);
    expect(app.layout().connections).toEqual(connections);
  });

  it('joins a dragged piece when the drag becomes a zoom', async () => {
    await app.commit(placePiece(app.workspace, 'straight_long', 500, 300));
    expect(app.layout().connections).toHaveLength(0);
    pointer('pointerdown', 500, 300, 1);
    pointer('pointermove', 220, 3, 1);
    pointer('pointerdown', 400, 3, 2);
    pointer('pointermove', 460, 3, 2);
    pointer('pointerup', 460, 3, 2);
    pointer('pointerup', 220, 3, 1);
    expect(app.layout().connections).toHaveLength(1);
  });

  it.each(['ctrlKey', 'metaKey'])('copies with D and %s, not the browser', (mod) => {
    click(0, 30);
    const event = new KeyboardEvent('keydown', {
      key: 'd',
      [mod]: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(objects()).toHaveLength(2);
  });
});

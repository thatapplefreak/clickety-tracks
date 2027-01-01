// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceLayout } from '../src/commands/workspace';
import { createEditor3D } from '../src/editor/editor3d';
import { EditorRuntime } from '../src/editor/runtime';
import { emptyLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOvalLayout } from '../src/layout/samples';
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

let app: EditorRuntime;

const ids = () => app.layout().pieces.map((piece) => piece.id);
const inspector = () => app.root.querySelector<HTMLElement>('[data-inspector]')!;
const button = (action: string) =>
  inspector().querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
const press = (key: string, extra: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key, ...extra }));
function click(x: number, y: number, extra: PointerEventInit = {}): void {
  for (const type of ['pointerdown', 'pointerup']) {
    app.ui.canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        clientX: x,
        clientY: y,
        bubbles: true,
        ...extra,
      }),
    );
  }
}

beforeEach(async () => {
  localStorage.clear();
  savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  app = await EditorRuntime.create(root);
  app.start();
  app.playing = false;
  app.ui.canvas.setPointerCapture = () => undefined;
  const track = {
    ...emptyLayout('Test'),
    pieces: ['one', 'two', 'three'].map((id, index) =>
      makePlacedPiece('straight_long', { id, x: 0, y: index * 100 }),
    ),
  };
  await app.commit(
    replaceLayout(app.workspace, placeObject(track, 'tree', 250, 0)),
    true,
  );
  app.selectedId = null;
  app.drawUi();
});

describe('editing track in the editor', () => {
  it.each([{}, { ctrlKey: true }, { metaKey: true }])(
    'duplicates the selected piece with D and %o as one undo step',
    async (mod) => {
      click(0, 100);
      press('d', mod);
      press('d', { ...mod, repeat: true });
      expect(ids()).toHaveLength(4);
      expect(app.selectedId).toBe(ids().at(-1));
      const copied = app.layout().pieces;
      await app.applyUndo();
      expect(ids()).toEqual(['one', 'two', 'three']);
      expect(app.history.canUndo).toBe(false);
      await app.applyRedo();
      expect(app.layout().pieces).toEqual(copied);
    },
  );

  it('deletes and duplicates several pieces, each as one undo step', async () => {
    click(0, 0);
    click(0, 200, { ctrlKey: true });
    expect(app.selectedIds).toEqual(['one', 'three']);
    expect(inspector().textContent).toContain('2 pieces selected');
    expect(app.history.canUndo).toBe(false);

    button('duplicate-piece')!.click();
    expect(ids()).toHaveLength(5);
    expect(app.selectedIds).toEqual(ids().slice(3));
    press('Delete');
    expect(ids()).toEqual(['one', 'two', 'three']);
    expect(app.selectedId).toBeNull();
    press('Backspace');
    expect(ids()).toHaveLength(3);

    await app.applyUndo();
    expect(ids()).toHaveLength(5);
    await app.applyUndo();
    expect(ids()).toEqual(['one', 'two', 'three']);
    expect(app.history.canUndo).toBe(false);
    await app.applyRedo();
    await app.applyRedo();
    expect(ids()).toEqual(['one', 'two', 'three']);
    expect(app.history.canRedo).toBe(false);
  });

  it('takes a piece out of the selection, and starts again with a plain click', () => {
    click(0, 0);
    click(0, 100, { metaKey: true });
    click(0, 0, { metaKey: true });
    expect(app.selectedIds).toEqual(['two']);
    expect(inspector().textContent).not.toContain('pieces selected');
    click(0, 200, { ctrlKey: true });
    click(0, 200);
    expect(app.selectedIds).toEqual(['three']);
    // Only track is picked in groups.
    click(250, 0, { ctrlKey: true });
    expect(app.selectedIds).toEqual([app.layout().objects[0]!.id]);
    click(0, 0, { ctrlKey: true });
    expect(app.selectedIds).toEqual(['one']);
  });

  it('leaves several selected pieces as they are with keys for one piece', () => {
    click(0, 0);
    click(0, 100, { ctrlKey: true });
    const before = app.layout();
    for (const key of ['r', 'f', 't']) press(key);
    expect(app.layout()).toBe(before);
    expect(app.history.canUndo).toBe(false);
  });

  it('has the same edits as buttons for one piece', () => {
    click(0, 0);
    button('duplicate-piece')!.click();
    expect(ids()).toHaveLength(4);
    button('delete')!.click();
    expect(ids()).toEqual(['one', 'two', 'three']);
    expect(button('duplicate-piece')).toBeNull();
  });

  it('picks several pieces in 3D, but not an object', () => {
    const editor = createEditor3D(app);
    editor.select('one');
    expect(editor.toggleSelected('two')).toBe(true);
    expect(app.selectedIds).toEqual(['one', 'two']);
    expect(editor.toggleSelected(app.layout().objects[0]!.id)).toBe(false);
    expect(app.selectedIds).toEqual(['one', 'two']);
  });

  it('derails a train when its track is deleted, and not when it is copied', async () => {
    await app.commit(replaceLayout(app.workspace, buildOvalLayout()), true);
    const [train] = app.trains;
    const other = ids().find((id) => app.trains.every((item) => item.pieceId !== id))!;
    app.selectedIds = [other, train!.pieceId];
    press('d');
    expect(app.trains[0]!.motion ?? 'running').toBe('running');
    await app.applyUndo();
    app.selectedIds = [other, train!.pieceId];
    press('Delete');
    expect(ids()).not.toContain(train!.pieceId);
    expect(app.trains[0]!.motion).toBe('derailing');
    await app.applyUndo();
    expect(app.trains[0]!.motion ?? 'running').toBe('running');
  });
});

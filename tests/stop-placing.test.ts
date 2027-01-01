// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceLayout } from '../src/commands/workspace';
import { createEditor3D } from '../src/editor/editor3d';
import { EditorRuntime } from '../src/editor/runtime';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import { DEFAULT_PREFS, savePrefs } from '../src/ui/prefs';
import { POINTER_HELP, SHORTCUTS } from '../src/ui/shortcuts';

const panByPixels = vi.hoisted(() => vi.fn());

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', () => ({
  TrackScene: class {
    fitLayout(): void {}
    refitOnResize(): void {}
    resize(): void {}
    render(): void {}
    screenToWorld(x: number, y: number) {
      return { x, y };
    }
    panByPixels = panByPixels;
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

const find = <T extends HTMLElement>(selector: string): T => {
  const node = app.root.querySelector<T>(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
};
const PIECE = '[data-type="straight_medium"]';
const TREE = '[data-object="tree"]';
const done = () => find('[data-action="done-placing"]');
const hint = () => find('[data-hint]');
const isHidden = (node: HTMLElement) => node.classList.contains('hidden');
const count = () => app.layout().pieces.length + app.layout().objects.length;
const pointer = (type: string, x: number, y: number, button = 0) =>
  app.ui.canvas.dispatchEvent(
    new PointerEvent(type, {
      pointerId: 1,
      button,
      clientX: x,
      clientY: y,
      bubbles: true,
    }),
  );
function click(x: number, y: number, button = 0): void {
  pointer('pointerdown', x, y, button);
  pointer('pointerup', x, y, button);
}

/** Nothing is being placed, and a click on the track selects it. */
function expectSelecting(): void {
  expect(app.placingTypeId).toBeNull();
  expect(app.placingObjectId).toBeNull();
  expect(app.ghost).toBeNull();
  expect(isHidden(done())).toBe(true);
  expect(hint().textContent).not.toContain('Placing');
  expect(find(PIECE).getAttribute('aria-pressed')).toBe('false');
  expect(find(TREE).getAttribute('aria-pressed')).toBe('false');
  pointer('pointermove', 310, 310);
  expect(app.ghost).toBeNull();
  const before = count();
  click(0, 0);
  expect(app.selectedId).toBe('track');
  expect(count()).toBe(before);
}

beforeEach(async () => {
  localStorage.clear();
  panByPixels.mockClear();
  vi.stubGlobal('requestAnimationFrame', () => 0);
  savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  app = await EditorRuntime.create(root);
  app.start();
  app.ui.canvas.setPointerCapture = () => undefined;
  const pieces = [makePlacedPiece('straight_long', { id: 'track', x: 0, y: 0 })];
  await app.commit(
    replaceLayout(app.workspace, { ...emptyLayout('Test'), pieces }),
    true,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  ['piece', PIECE, 'Medium straight'],
  ['object', TREE, 'Tree'],
])('placing a %s', (_kind, choice, name) => {
  beforeEach(() => {
    expect(isHidden(done())).toBe(true);
    find(choice).click();
    pointer('pointermove', 300, 300);
  });

  it('says what is being placed and how to stop, in 2D and 3D', () => {
    const text = `Placing ${name}. Click to place. Esc or Done to stop.`;
    expect(hint().textContent).toBe(text);
    expect(isHidden(done())).toBe(false);
    app.setView(true);
    expect(hint().textContent).toBe(text);
    expect(isHidden(done())).toBe(false);
  });

  it('keeps placing on each click until Done', () => {
    click(300, 300);
    click(300, -300);
    expect(count()).toBe(3);
    done().click();
    expect(document.activeElement).toBe(app.ui.canvas);
    expectSelecting();
  });

  it('stops when the same choice is clicked again', () => {
    find(choice).click();
    expectSelecting();
  });

  it('changes to another choice without stopping', () => {
    find('[data-type="straight_long"]').click();
    expect(app.placingTypeId).toBe('straight_long');
    expect(app.placingObjectId).toBeNull();
    expect(isHidden(done())).toBe(false);
  });

  it('stops on Escape', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expectSelecting();
  });

  it('stops on a right-click in 2D, without placing or panning', () => {
    pointer('pointerdown', 300, 300, 2);
    pointer('pointermove', 340, 300);
    pointer('pointerup', 340, 300, 2);
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    app.ui.canvas.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(count()).toBe(1);
    expect(panByPixels).not.toHaveBeenCalled();
    expectSelecting();
  });

  it('stops from the 3D view, once', () => {
    const editor = createEditor3D(app);
    expect(editor.stopPlacing()).toBe(true);
    expect(editor.stopPlacing()).toBe(false);
    expect(count()).toBe(1);
    expectSelecting();
  });
});

it('keeps the Done button when table hints are turned off', () => {
  app.prefs = { ...app.prefs, showHints: false };
  find(PIECE).click();
  expect(isHidden(hint())).toBe(true);
  expect(isHidden(done())).toBe(false);
});

it('still pans with a right-drag when nothing is being placed', () => {
  pointer('pointerdown', 300, 300, 2);
  pointer('pointermove', 340, 310);
  pointer('pointerup', 340, 310, 2);
  expect(panByPixels).toHaveBeenCalledWith(40, 10);
});

it('lists the ways to stop in the help panel', () => {
  expect(SHORTCUTS.find((row) => row.id === 'cancel')).toMatchObject({
    keys: [['Esc']],
    action: 'Stop placing a piece or object',
  });
  expect(POINTER_HELP.map((row) => row.input)).toContain('Right-click while placing');
});

// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceLayout } from '../src/commands/workspace';
import { createEditor3D } from '../src/editor/editor3d';
import { EditorRuntime } from '../src/editor/runtime';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import {
  HINT_DISMISSED_KEY,
  loadHintDismissed,
  saveHintDismissed,
} from '../src/ui/hint-bubble';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../src/ui/prefs';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});
vi.mock('../src/editor/scene3d', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene3D: createFakeEditorScene().TrackScene3D };
});

let app: EditorRuntime;

const find = <T extends HTMLElement>(selector: string): T => {
  const node = app.root.querySelector<T>(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
};
const hint = () => find('[data-hint]');
const close = () => find<HTMLButtonElement>('[data-action="dismiss-hint"]');
const hintsBox = () => find<HTMLInputElement>('[data-show-hints]');
const isHidden = (node: HTMLElement) => node.classList.contains('hidden');
const pointer = (type: string, x: number, y: number, extra: PointerEventInit = {}) =>
  app.ui.canvas.dispatchEvent(
    new PointerEvent(type, {
      pointerId: 1,
      clientX: x,
      clientY: y,
      bubbles: true,
      ...extra,
    }),
  );

async function start(): Promise<void> {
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
}

function setHints(on: boolean): void {
  const box = hintsBox();
  box.checked = on;
  box.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('requestAnimationFrame', () => 0);
  savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
  await start();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the saved dismissal', () => {
  it('is kept under its own key, apart from the other settings', () => {
    const before = localStorage.getItem('train-table.ui-prefs');
    saveHintDismissed(true);
    expect(localStorage.getItem(HINT_DISMISSED_KEY)).toBe('1');
    expect(loadHintDismissed()).toBe(true);
    expect(localStorage.getItem('train-table.ui-prefs')).toBe(before);
    saveHintDismissed(false);
    expect(localStorage.getItem(HINT_DISMISSED_KEY)).toBeNull();
    expect(loadHintDismissed()).toBe(false);
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadHintDismissed(broken)).toBe(false);
    expect(() => saveHintDismissed(true, broken)).not.toThrow();
  });
});

describe('the navigation hint', () => {
  it('shows with an accessible close button at first', () => {
    expect(isHidden(hint())).toBe(false);
    expect(isHidden(close())).toBe(false);
    expect(close().getAttribute('aria-label')).toBe('Dismiss navigation hint');
    expect(hintsBox().checked).toBe(true);
  });

  it('stays after selecting, clicking and fitting', async () => {
    pointer('pointerdown', 0, 0);
    pointer('pointerup', 0, 0);
    expect(app.selectedId).toBe('track');
    pointer('pointerdown', 400, 400);
    pointer('pointermove', 401, 401);
    pointer('pointerup', 401, 401);
    app.setView(true);
    app.setView(false);
    window.dispatchEvent(new Event('resize'));
    expect(isHidden(hint())).toBe(false);
    expect(loadHintDismissed()).toBe(false);
  });

  it('closes with its button and stays closed after a reload', async () => {
    close().click();
    expect(isHidden(hint())).toBe(true);
    expect(isHidden(close())).toBe(true);
    expect(loadHintDismissed()).toBe(true);
    await start();
    expect(isHidden(hint())).toBe(true);
    // Only the new key was written.
    expect(loadPrefs().showHints).toBe(true);
  });

  it('hides after a drag-pan of the empty table', () => {
    pointer('pointerdown', 400, 400);
    pointer('pointermove', 440, 410);
    expect(isHidden(hint())).toBe(true);
    pointer('pointerup', 440, 410);
    expect(loadHintDismissed()).toBe(true);
  });

  it('hides after a right-drag pan', () => {
    pointer('pointerdown', 0, 0, { button: 2 });
    pointer('pointermove', 30, 0, { button: 2 });
    expect(isHidden(hint())).toBe(true);
  });

  it('hides after a wheel zoom', () => {
    app.ui.canvas.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: 100,
        clientX: 10,
        clientY: 10,
        cancelable: true,
      }),
    );
    expect(isHidden(hint())).toBe(true);
  });

  it('hides after a two-finger pinch, but not a still second finger', () => {
    pointer('pointerdown', 100, 100, { pointerType: 'touch' });
    pointer('pointerdown', 200, 100, { pointerId: 2, pointerType: 'touch' });
    pointer('pointermove', 201, 100, { pointerId: 2, pointerType: 'touch' });
    expect(isHidden(hint())).toBe(false);
    pointer('pointermove', 260, 100, { pointerId: 2, pointerType: 'touch' });
    expect(isHidden(hint())).toBe(true);
  });

  it('hides when the 3D view is turned, panned or zoomed', () => {
    app.setView(true);
    createEditor3D(app).viewMoved?.();
    expect(isHidden(hint())).toBe(true);
  });

  it('does not hide what is being placed', () => {
    close().click();
    find('[data-type="straight_medium"]').click();
    expect(isHidden(hint())).toBe(false);
    expect(hint().textContent).toContain('Placing');
    expect(isHidden(close())).toBe(true);
    app.stopPlacing();
    expect(isHidden(hint())).toBe(true);
  });

  it('comes back when hints are turned on again in the settings', () => {
    close().click();
    expect(hintsBox().checked).toBe(false);
    setHints(true);
    expect(isHidden(hint())).toBe(false);
    expect(loadHintDismissed()).toBe(false);
    expect(app.prefs.showHints).toBe(true);
  });

  it('follows the settings when hints are turned off and on', () => {
    setHints(false);
    expect(isHidden(hint())).toBe(true);
    expect(isHidden(close())).toBe(true);
    setHints(true);
    expect(isHidden(hint())).toBe(false);
  });
});

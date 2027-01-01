// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceLayout } from '../src/commands/workspace';
import { createEditor3D } from '../src/editor/editor3d';
import { EditorRuntime } from '../src/editor/runtime';
import { quantityOf, setQuantity } from '../src/layout/collection';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { Collection } from '../src/layout/types';
import { DEFAULT_PREFS, savePrefs } from '../src/ui/prefs';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', () => ({
  TrackScene: class {
    fitLayout(): void {}
    refitOnResize(): void {}
    resize(): void {}
    render(): void {}
  },
}));
vi.mock('../src/editor/scene3d', () => ({
  TrackScene3D: class {
    resize(): void {}
    render(): void {}
  },
}));

let app: EditorRuntime;
let frames: FrameRequestCallback[] = [];
let clock = 0;

function runFrames(count: number): void {
  for (let i = 0; i < count; i += 1) {
    clock += 50;
    for (const frame of frames.splice(0)) frame(clock);
  }
}

function find<T extends HTMLElement>(selector: string): T {
  const node = app.root.querySelector<T>(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
}

const click = (action: string) => find(`[data-action="${action}"]`).click();

/** Answer the confirm dialog, which is always the last one added. */
async function answer(label: string): Promise<void> {
  const button = await vi.waitFor(() => {
    const dialog = [...app.root.querySelectorAll('dialog')].at(-1)!;
    const match = [...dialog.querySelectorAll('button')].find(
      (item) => item.textContent === label,
    );
    if (!match) throw new Error(`No ${label} button`);
    return match;
  });
  button.click();
}

async function openSuggestions(): Promise<void> {
  click('open-suggest');
  click('run-suggest');
  await vi.waitFor(() => find('[data-suggest-results] h3'), { timeout: 10_000 });
}

function setCollection(collection: Collection): void {
  app.workspace = { ...app.workspace, collection };
  app.drawUi();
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
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('paste import', () => {
  it('adds matched pieces and sets, and leaves the rest in the box', () => {
    const before = app.workspace.collection;
    const count = (typeId: string) =>
      quantityOf(app.workspace.collection, typeId) - quantityOf(before, typeId);
    app.ui.pasteBox.value = '4x large curve, 2 brio switch\n33773';
    click('import-paste');
    expect(count('curve_large')).toBe(4 + 12);
    expect(count('ramp_ascending')).toBe(2);
    expect(app.ui.pasteBox.value).toBe('2 brio switch');
    expect(find('[data-paste-report]').textContent).toContain('Matched 2 line(s).');
    expect(find('[data-paste-report] li').textContent).toContain('2 brio switch');

    const after = app.workspace.collection;
    click('import-paste');
    expect(app.workspace.collection).toBe(after);
  });
});

describe('suggestions', () => {
  it('loads the chosen suggestion into the current layout', async () => {
    await openSuggestions();
    const { id } = app.layout();
    const card = find('[data-suggest-results] [data-suggestion]');
    const name = card.querySelector('strong')!.textContent!.split(' · ')[0];
    card.querySelector('button')!.click();
    await answer('Load');
    await vi.waitFor(() => expect(app.layout().name).toBe(name));
    expect(app.layout().id).toBe(id);
    expect(app.layout().pieces.length).toBeGreaterThan(0);
    await vi.waitFor(() => expect(app.ui.suggestDialog.open).toBe(false));
  });

  it('adds the unlock pieces and loads the layout they unlock', async () => {
    setCollection({ revision: 1, products: [] });
    await openSuggestions();
    const card = find('[data-unlock]');
    const name = card.querySelector('strong')!.textContent!.split(' · ')[0];
    card.querySelector('button')!.click();
    await answer('Load');
    await vi.waitFor(() => expect(app.layout().name).toBe(name));
    for (const piece of app.layout().pieces) {
      expect(quantityOf(app.workspace.collection, piece.typeId)).toBeGreaterThan(0);
    }
    expect(app.ui.status.dataset.kind).toBeUndefined();
  });
});

/** Load a single straight, which a train soon runs off. */
async function loadDeadEnd(): Promise<void> {
  await app.commit(
    replaceLayout(app.workspace, {
      ...emptyLayout('Dead end'),
      pieces: [makePlacedPiece('straight_long', { x: 0, y: 0 })],
    }),
    true,
  );
}

describe('button names', () => {
  it('names each clear and delete button for what it removes', () => {
    const names = [...app.root.querySelectorAll('button')]
      .map((item) => item.getAttribute('aria-label') ?? item.textContent)
      .filter((name) => /clear|blank|delete/i.test(name));
    expect(names.sort()).toEqual(['Clear table', 'Delete layout', 'Delete piece']);
  });
});

describe('train panel', () => {
  it('labels the motion of each train', () => {
    const labels = [...app.root.querySelectorAll('[data-testid="train-motion"]')];
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.map((label) => label.textContent)).toEqual(
      app.layout().trains.map(() => 'running'),
    );
  });

  it('follows a wreck without redrawing the whole UI', async () => {
    await loadDeadEnd();
    runFrames(1);
    const label = find('[data-testid="train-motion"]');
    const slider = find('[data-train-speed]');
    const badge = find('[data-wreck-badge]');
    // Any wreck message already up, so that showing one cannot cause the update.
    app.lastWreckAlert = 'A train derailed. Click it to put it back on the track.';
    const render = vi.spyOn(app.ui, 'render');
    const update = vi.spyOn(app.ui, 'updateMotion');
    const seen = [label.textContent];
    for (let i = 0; i < 120; i += 1) {
      const before = app.lastWreckAlert;
      runFrames(1);
      app.lastWreckAlert = before;
      expect(label.textContent).toBe(app.trains[0]!.motion ?? 'running');
      if (label.textContent !== seen.at(-1)) seen.push(label.textContent);
    }
    expect(seen).toEqual(['running', 'derailing', 'toppled']);
    expect(badge.classList.contains('hidden')).toBe(false);
    expect(render).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(2);
    expect(slider.isConnected).toBe(true);
  });
});

describe('F while placing over stacked track', () => {
  const pressF = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }));

  async function aimAt(typeId: string, x: number, z: number): Promise<void> {
    await app.commit(
      replaceLayout(app.workspace, {
        ...emptyLayout('Stacked'),
        pieces: [
          makePlacedPiece('straight_long', { id: 'low', x: 0, y: 0 }),
          makePlacedPiece('straight_long', { id: 'high', x: 0, y: 0, z: 64 }),
        ],
      }),
      true,
    );
    app.placingTypeId = typeId;
    createEditor3D(app).hoverPlace(x, 2, z);
  }

  it.each([64, 0])('keeps a straight at the %i mm joint it was aimed at', async (z) => {
    await aimAt('straight_long', 218, z);
    expect(app.ghost).toMatchObject({ flipped: false, z });
    pressF();
    expect(app.ghost).toMatchObject({ flipped: true, z });
    expect(app.snapOk).toBe(true);
  });

  it('keeps a ramp at the upper joint when its own height changes', async () => {
    await aimAt('ramp_ascending', 218, 64);
    const before = app.ghost!;
    expect(before.z).toBe(64);
    pressF();
    // Its high end is now at the joint, so the ramp itself is at table height.
    expect(app.ghost).toMatchObject({ flipped: true, z: 0 });
    pressF();
    expect(app.ghost).toMatchObject({ flipped: false, z: 64 });
  });

  it('forgets the height aimed at in 3D after a switch to 2D', async () => {
    app.setView(true);
    await aimAt('straight_long', 218, 64);
    expect(app.ghost).toMatchObject({ z: 64 });
    app.setView(false);
    pressF();
    // The same joint a 2D pointer at this spot picks.
    expect(app.ghost).toMatchObject({ flipped: true, z: 0 });
  });
});

describe('status line', () => {
  const overuse = () => {
    setCollection(setQuantity(app.workspace.collection, 'straight_long', 0));
  };

  async function wreck(): Promise<void> {
    await loadDeadEnd();
    runFrames(80);
  }

  it('keeps the wreck message until the trains are re-railed', async () => {
    await wreck();
    const { status } = app.ui;
    expect(status.dataset.kind).toBe('warn');
    expect(status.textContent).toContain('derailed');
    app.drawUi();
    expect(status.textContent).toContain('derailed');
    click('rerail');
    expect(status.textContent).toBe('');
    expect(status.dataset.kind).toBeUndefined();
  });

  it('shows the wreck over an overuse warning, then the warning again', async () => {
    overuse();
    await wreck();
    const { status } = app.ui;
    expect(status.textContent).toContain('derailed');
    click('rerail');
    expect(status.dataset.kind).toBe('overuse');
    expect(status.textContent).toContain('Using more than you own');
  });

  it('clears only its own overuse warning', () => {
    const { status } = app.ui;
    overuse();
    expect(status.dataset.kind).toBe('overuse');
    setCollection(setQuantity(app.workspace.collection, 'straight_long', 12));
    expect(status.textContent).toBe('');
    status.textContent = 'Import failed';
    status.dataset.kind = 'error';
    app.drawUi();
    expect(status.textContent).toBe('Import failed');
  });
});

describe('train options', () => {
  const pick = (selector: string, value: string) => {
    const select = find<HTMLSelectElement>(selector);
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('saves a train’s speed and routing and keeps it where it is', () => {
    runFrames(10);
    const { id, pieceId, distanceMm } = app.trains[0]!;
    pick(`[data-train-pace="${id}"]`, 'slow');
    pick(`[data-train-routing="${id}"]`, 'random');
    expect(app.layout().trains[0]).toMatchObject({ speedMmS: 45, routing: 'random' });
    expect(app.trains[0]).toMatchObject({ pieceId, distanceMm, targetSpeedMmS: 45 });
    expect(find<HTMLSelectElement>(`[data-train-pace="${id}"]`).value).toBe('slow');
  });

  it('shows a speed set by slider as custom', () => {
    const { id } = app.trains[0]!;
    const slider = find<HTMLInputElement>(`[data-train-speed="${id}"]`);
    slider.value = '120';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    app.drawUi();
    expect(find<HTMLSelectElement>(`[data-train-pace="${id}"]`).value).toBe('custom');
  });

  it('uses a speed that was saved elsewhere when the layout is loaded again', async () => {
    const layout = app.layout();
    const trains = layout.trains.map((train) => ({ ...train, speedMmS: 150 }));
    await app.commit(replaceLayout(app.workspace, { ...layout, trains }), true);
    expect(app.trains[0]!.targetSpeedMmS).toBe(150);
  });

  it('turns safe running on for the layout, and undoes it', async () => {
    const box = find<HTMLInputElement>('[data-safe-running]');
    expect(box.checked).toBe(false);
    box.click();
    expect(app.layout().safeRunning).toBe(true);
    await app.applyUndo();
    expect(app.layout().safeRunning ?? false).toBe(false);
  });

  it('uncouples the last car into a train of its own', () => {
    const count = app.trains.length;
    const { id, cars } = app.trains[0]!;
    find(`[data-action="uncouple-train"][data-train="${id}"]`).click();
    expect(app.trains).toHaveLength(count + 1);
    expect(app.layout().trains).toHaveLength(count + 1);
    expect(app.histories).toHaveLength(count + 1);
    expect(app.trains[0]!.cars).toHaveLength(cars.length - 1);
    runFrames(30);
    const loose = app.trains.at(-1)!;
    expect(app.root.querySelector(`[data-train-pace="${loose.id}"]`)).toBeNull();
    expect(find(`[data-train-motion="${loose.id}"]`).textContent).toBe('parked');
    const button = find<HTMLButtonElement>(
      `[data-action="uncouple-train"][data-train="${loose.id}"]`,
    );
    expect(button.disabled).toBe(true);
  });
});

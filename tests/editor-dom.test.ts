// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceLayout } from '../src/commands/workspace';
import { spawnTrains } from '../src/editor/session';
import { createEditor3D } from '../src/editor/editor3d';
import { EditorRuntime } from '../src/editor/runtime';
import { quantityOf, setQuantity } from '../src/layout/collection';
import { emptyLayout, parseWorkspace } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOvalLayout } from '../src/layout/samples';
import type { Collection } from '../src/layout/types';
import { addTrain, setSafeRunning, setTrainOptions } from '../src/train/roster';
import { addCatalogSet } from '../src/ui/collection-model';
import { setTableSize } from '../src/ui/layout-ops';
import { DEFAULT_PREFS, savePrefs } from '../src/ui/prefs';
import { SHORTFALL_KEY } from '../src/ui/shortfall';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});
const view3d = vi.hoisted(() => ({ built: 0, broken: false }));
vi.mock('../src/editor/scene3d', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return {
    TrackScene3D: createFakeEditorScene({
      scene3d: {
        onConstruct() {
          if (view3d.broken) throw new Error('No 3D here');
          view3d.built += 1;
        },
      },
    }).TrackScene3D,
  };
});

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
  Object.assign(view3d, { built: 0, broken: false });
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

/** The 3D view, once its code has loaded. */
function loaded3d(): Promise<NonNullable<EditorRuntime['scene3d']>> {
  return vi.waitFor(() => {
    if (!app.scene3d) throw new Error('The 3D view has not loaded');
    return app.scene3d;
  });
}

describe('loading the 3D view', () => {
  const pressed = (action: string) =>
    find(`[data-action="${action}"]`).getAttribute('aria-pressed');
  const loadingHidden = () => find('[data-view3d-loading]').classList.contains('hidden');

  it('waits until 3D is first opened, and shows that it is loading', async () => {
    runFrames(3);
    await app.commit(app.workspace, true);
    expect(app.scene3d).toBeNull();
    expect(loadingHidden()).toBe(true);

    click('view3d');
    expect(pressed('view3d')).toBe('true');
    expect(loadingHidden()).toBe(false);
    expect(app.ui.view3dSlot.getAttribute('aria-busy')).toBe('true');
    // The trains keep running meanwhile.
    runFrames(3);

    const render = vi.spyOn(await loaded3d(), 'render');
    await vi.waitFor(() => expect(loadingHidden()).toBe(true));
    expect(app.ui.view3dSlot.getAttribute('aria-busy')).toBe('false');
    runFrames(1);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('builds one view when 3D is pressed again, and stays in 2D if asked', async () => {
    click('view3d');
    click('view2d');
    click('view3d');
    click('view2d');
    await loaded3d();
    await vi.waitFor(() => expect(loadingHidden()).toBe(true));
    expect(pressed('view2d')).toBe('true');
    click('view3d');
    expect(loadingHidden()).toBe(true);
    expect(view3d.built).toBe(1);
  });

  it('goes back to 2D with a message if it cannot load, then can try again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    view3d.broken = true;
    click('view3d');
    await vi.waitFor(() => expect(pressed('view2d')).toBe('true'));
    expect(app.ui.status.textContent).toMatch(/Could not open the 3D view/);
    await vi.waitFor(() => expect(loadingHidden()).toBe(true));
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();

    view3d.broken = false;
    click('view3d');
    await loaded3d();
    expect(pressed('view3d')).toBe('true');
  });
});

describe('table size', () => {
  it('fits both views again', async () => {
    app.setView(true);
    const flat = vi.spyOn(app.scene, 'fitLayout');
    const deep = vi.spyOn(await loaded3d(), 'fitLayout');
    await app.commit(setTableSize(app.workspace, 3000, 2000), true);
    for (const fit of [flat, deep]) {
      expect(fit).toHaveBeenCalledTimes(1);
      expect(fit.mock.calls[0]![0].table).toMatchObject({ widthMm: 3000, depthMm: 2000 });
    }
  });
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

  it('names the set an official layout copies, and links to its page', async () => {
    // On top of the starting collection, which has better-scoring layouts of its own.
    setCollection(addCatalogSet(app.workspace.collection, 'thomas.bdg59'));
    await openSuggestions();
    const cards = [...app.root.querySelectorAll('[data-suggestion]')];
    const card = cards.find((item) =>
      item.textContent?.includes('As pictured for Thomas Steaming Around Sodor'),
    )!;
    expect(card.querySelector('a')!.href).toBe(
      'https://thomaswoodenrailway.fandom.com/wiki/Steaming_Around_Sodor_(2014)',
    );
    expect(card.querySelector('.unconfirmed')!.textContent).toContain('3 inch straight');
    card.querySelector('button')!.click();
    await answer('Load');
    await vi.waitFor(() =>
      expect(app.layout().name).toBe('Steaming Around Sodor layout'),
    );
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
  it('has no Close loop command, as loops close by themselves', () => {
    const labels = [...document.querySelectorAll('button')].map((item) =>
      item.textContent?.trim(),
    );
    expect(labels).toContain('Shortcuts');
    expect(labels).not.toContain('Close loop');
  });

  it('names each clear and delete button for what it removes', () => {
    app.selectedId = app.layout().pieces[0]!.id;
    app.drawUi();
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
  it('stacks the wreck badge after the status in the same overlay', () => {
    expect(app.ui.status.nextElementSibling).toBe(find('[data-wreck-badge]'));
    expect(app.ui.status.parentElement?.classList.contains('stage-notices')).toBe(true);
  });

  it('dismisses a notification through its focusable button', () => {
    app.ui.toast.show('Test notification');
    const close = find('.toast button');
    close.focus();
    expect(document.activeElement).toBe(close);
    close.click();
    expect(close.isConnected).toBe(false);
  });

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

  const toggle = () => find<HTMLButtonElement>('[data-shortfall-toggle]');

  it('minimizes the overuse warning to a count and expands it again', () => {
    overuse();
    const button = toggle();
    const text = app.ui.status.querySelector('span')!;
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-label')).toMatch(/^Minimize/);
    expect(text.hidden).toBe(false);
    button.focus();
    button.click();
    app.drawUi();
    expect(toggle()).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(text.hidden).toBe(true);
    expect(button.textContent).toMatch(/^\d+ short$/);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toMatch(/^Show .*, \d+ pieces? short$/);
    button.click();
    expect(text.hidden).toBe(false);
    expect(localStorage.getItem(SHORTFALL_KEY)).toBe('0');
  });

  it('stays minimized while the shortfall changes, clears and returns', () => {
    overuse();
    toggle().click();
    const before = parseInt(toggle().textContent!, 10);
    setCollection(setQuantity(app.workspace.collection, 'straight_long', 1));
    expect(toggle().textContent).toBe(`${before - 1} short`);
    setCollection(setQuantity(app.workspace.collection, 'straight_long', 12));
    expect(app.ui.status.childNodes).toHaveLength(0);
    overuse();
    expect(toggle().textContent).toBe(`${before} short`);
  });

  it('shows other messages in full while the overuse warning is minimized', async () => {
    overuse();
    toggle().click();
    await wreck();
    expect(app.ui.status.textContent).toContain('derailed');
    expect(app.ui.status.querySelector('button')).toBeNull();
    click('rerail');
    expect(toggle().textContent).toMatch(/ short$/);
  });
});

describe('train options', () => {
  /** Drag a slider and let it go. */
  const slide = (slider: HTMLInputElement, value: number) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  };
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
    const pace = find<HTMLSelectElement>(`[data-train-pace="${id}"]`);
    expect(pace.value).toBe('custom');
    expect(slider.isConnected).toBe(true);
    slider.value = '45';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    expect(pace.value).toBe('slow');
  });

  it('shows the speed for all trains on each of them', () => {
    slide(app.ui.speedInput, 120);
    for (const { id } of app.trains) {
      expect(find<HTMLSelectElement>(`[data-train-pace="${id}"]`).value).toBe('custom');
      expect(find<HTMLInputElement>(`[data-train-speed="${id}"]`).value).toBe('120');
    }
    expect(app.layout().trains.map((train) => train.speedMmS)).toEqual(
      app.trains.map(() => 120),
    );
  });

  it('saves a slider speed, which a speed saved elsewhere then replaces', async () => {
    const { id } = app.trains[0]!;
    const speedSlider = () => find<HTMLInputElement>(`[data-train-speed="${id}"]`);
    slide(speedSlider(), 140);
    slide(speedSlider(), 150);
    expect(app.layout().trains[0]!.speedMmS).toBe(150);
    // What run_trains with `speed: normal` saves.
    const normal = setTrainOptions(app.layout(), id, { speed: 'normal' });
    await app.commit(replaceLayout(app.workspace, normal), true);
    expect(app.trains[0]!.targetSpeedMmS).toBe(90);

    slide(speedSlider(), 140);
    slide(speedSlider(), 150);
    await app.applyUndo();
    expect(app.trains[0]!.targetSpeedMmS).toBe(90);
    await app.applyRedo();
    expect(app.trains[0]!.targetSpeedMmS).toBe(150);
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

  it("keeps a train's options open when the list is drawn again", () => {
    const id = app.layout().trains[0]!.id;
    const toggle = () => find(`[data-action="toggle-train-options"][data-train="${id}"]`);
    const hidden = () =>
      find(`[data-train-options="${id}"]`).classList.contains('hidden');
    expect(hidden()).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    toggle().click();
    pick(`[data-train-pace="${id}"]`, 'slow');
    app.drawUi();
    expect(hidden()).toBe(false);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    toggle().click();
    app.drawUi();
    expect(hidden()).toBe(true);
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

  it('undoes a coupling on its own', async () => {
    const [first, second] = app.layout().trains;
    find(`[data-action="remove-train"][data-train="${second!.id}"]`).click();
    pick(`[data-train-pace="${first!.id}"]`, 'slow');
    find(`[data-action="uncouple-train"][data-train="${first!.id}"]`).click();
    const before = app.layout().trains;
    expect(before).toHaveLength(2);
    for (let i = 0; i < 3000 && app.layout().trains.length > 1; i += 1) runFrames(1);
    expect(app.layout().trains).toHaveLength(1);
    await app.applyUndo();
    expect(app.layout().trains).toEqual(before);
    expect(app.trains).toHaveLength(2);
    await app.applyRedo();
    expect(app.layout().trains).toHaveLength(1);
  });

  it('keeps a split-off engine parked through undo, redo and reload', async () => {
    const layout = app.layout();
    const [train] = layout.trains;
    const engine = { kind: 'engine' as const, lengthMm: 78 };
    const double = { ...train!, cars: [engine, engine] };
    await app.commit(replaceLayout(app.workspace, { ...layout, trains: [double] }), true);
    find(`[data-action="uncouple-train"][data-train="${double.id}"]`).click();
    const { id } = app.trains.at(-1)!;
    const split = () => app.trains.find((item) => item.id === id)!;
    const expectParked = () => {
      const { pieceId, distanceMm } = split();
      runFrames(20);
      expect(split()).toMatchObject({ pieceId, distanceMm, parked: true });
    };
    await app.applyUndo();
    expect(split()).toBeUndefined();
    await app.applyRedo();
    expectParked();
    app.refreshTrain();
    expectParked();
    click('rerail');
    expectParked();

    const text = JSON.stringify(app.workspace);
    const reloaded = parseWorkspace(JSON.parse(text) as unknown, text.length);
    const spawned = spawnTrains(reloaded.layouts.find((l) => l.id === app.layout().id)!);
    expect(spawned.trains.at(-1)).toMatchObject({ id, parked: true, speedMmS: 0 });

    pick(`[data-train-pace="${id}"]`, 'normal');
    expect(app.layout().trains.at(-1)!.parked).toBeUndefined();
    app.refreshTrain();
    expect(split().parked).toBeFalsy();
  });

  it('says when safe running holds every train, until one is removed', async () => {
    // Six trains are too many for the 12-piece oval.
    let layout = setSafeRunning(buildOvalLayout(), true);
    while (layout.trains.length < 6) layout = addTrain(layout, []).layout;
    await app.commit(replaceLayout(app.workspace, layout), true);
    const { status } = app.ui;
    runFrames(20);
    expect(status.dataset.kind).toBeUndefined();
    runFrames(100);
    expect(status.dataset.kind).toBe('waiting');
    expect(status.textContent).toContain('Every train is waiting');
    app.drawUi();
    expect(status.dataset.kind).toBe('waiting');
    find('[data-action="remove-train"]').click();
    runFrames(100);
    expect(status.textContent).toBe('');
  });
});

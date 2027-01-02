// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCatalogSet } from '../src/catalog/api';
import { nextTrainName } from '../src/editor/toolbar';
import { EditorRuntime } from '../src/editor/runtime';
import { quantityOf } from '../src/layout/collection';
import { makePlacedPiece } from '../src/layout/piece';
import { READY_LAYOUTS } from '../src/presets/ready';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../src/ui/prefs';
import { SHORTCUTS, shortcutFor } from '../src/ui/shortcuts';
import { applyTheme, THEME_COLORS } from '../src/ui/theme';
import * as THREE from 'three';
import { emptyLayout } from '../src/layout/document';
import { FLOOR_COLORS } from '../src/render3d/table';
import { SCENE_BACKGROUNDS, TrackView3D } from '../src/render3d/view';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});
vi.mock('../src/editor/scene3d', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene3D: createFakeEditorScene().TrackScene3D };
});
// Only for the theme check on the real 3D view, which needs a renderer.
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    shadowMap = {};
    setPixelRatio = vi.fn();
    setClearColor = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
  },
}));

const press = (key: string, extra: Partial<KeyboardEventInit> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...extra,
});

describe('shortcuts', () => {
  it('finds each listed key', () => {
    for (const row of SHORTCUTS) {
      for (const combo of row.keys) {
        const last = combo.at(-1)!;
        const key = { Space: ' ', Esc: 'Escape' }[last] ?? last;
        const event = press(key, {
          ctrlKey: combo.includes('Ctrl/Cmd'),
          shiftKey: combo.includes('Shift'),
        });
        expect(shortcutFor(event), combo.join('+')).toBe(row.id);
      }
    }
  });

  it('leaves browser shortcuts such as Ctrl+R alone', () => {
    for (const key of ['r', 'f', 't', '1', '2']) {
      expect(shortcutFor(press(key, { ctrlKey: true }))).toBeNull();
      expect(shortcutFor(press(key, { metaKey: true }))).toBeNull();
    }
  });
});

describe('train names', () => {
  it('skips a number already in use', () => {
    expect(nextTrainName(['Blue train', 'Green train'])).toBe('Train 3');
    expect(nextTrainName(['Blue train', 'Train 3'])).toBe('Train 4');
  });
});

describe('print styles', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const print = css.slice(css.indexOf('@media print {'));

  it.each(['.welcome', '.topbar', '.panel', '.modal', '.issue-overlay'])(
    'hides %s on paper',
    (selector) => {
      const hidden = print.slice(0, print.indexOf('display: none !important'));
      expect(css).toContain('@media print {');
      expect(hidden).toContain(`  ${selector},\n`);
    },
  );

  it('keeps the canvas in shape', () => {
    expect(print).toContain('object-fit: contain');
  });
});

describe('theme contrast', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const tokens = (theme: string) => {
    const block = css.slice(css.indexOf(`:root[data-theme='${theme}'] {`));
    const body = block.slice(0, block.indexOf('}'));
    return new Map(
      [...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
    );
  };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const value = parseInt(hex.slice(at, at + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high! + 0.05) / (low! + 0.05);
  };

  it.each(['warm', 'dusk'])('keeps text readable in %s', (theme) => {
    const colors = tokens(theme);
    const check = (ink: string, surface: string, least: number) =>
      expect(
        contrast(colors.get(ink)!, colors.get(surface)!),
        `${ink} on ${surface}`,
      ).toBeGreaterThanOrEqual(least);
    for (const surface of ['panel', 'card', 'btn', 'btn-hover', 'field']) {
      check('ink', surface, 4.5);
    }
    for (const surface of ['panel', 'card', 'field']) check('muted', surface, 4.5);
    for (const surface of ['panel', 'btn', 'danger-soft']) check('danger', surface, 4.5);
    check('accent-ink', 'accent', 4.5);
    check('accent-ink', 'accent-hover', 4.5);
    check('accent', 'card', 4.5);
    check('warn', 'warn-soft', 4.5);
    check('warn', 'panel', 4.5);
    check('bar-ink', 'bar-btn', 4.5);
    check('bar-ink', 'bar-btn-hover', 4.5);
    check('bar-muted', 'bar', 4.5);
    check('field-line', 'field', 3);
    check('focus', 'panel', 3);
    // Links, and the edges of controls (WCAG 1.4.11).
    for (const surface of ['panel', 'card', 'paper']) {
      check('accent', surface, 4.5);
      check('accent-hover', surface, 4.5);
    }
    for (const surface of ['panel', 'card', 'paper']) check('btn-line', surface, 3);
    check('ink', 'preview-bg', 4.5);
  });

  it.each(['warm', 'dusk'] as const)('sets every theme token in %s', (theme) => {
    const colors = tokens(theme);
    for (const name of ['line', 'btn-line', 'preview-bg', 'stage', 'chrome']) {
      expect(colors.has(name), name).toBe(true);
    }
    expect(colors.get('chrome')).toBe(THEME_COLORS[theme]);
    expect(colors.get('chrome')).toBe(
      theme === 'warm' ? colors.get('paper') : colors.get('bar'),
    );
  });

  it('has spacing and radius steps', () => {
    for (const step of [1, 2, 3, 4, 5, 6]) {
      expect(css).toMatch(new RegExp(`--space-${step}: \\d+px;`));
    }
    expect(css).toContain('--radius-m: 10px;');
    expect(css).toMatch(/\.suggest-preview svg \{[^}]*background: var\(--preview-bg\);/);
    expect(css).not.toContain('#eee4d2;\n}');
  });

  it('keeps the chosen ring on an over-used piece card', () => {
    expect(css).toMatch(
      /\.piece-card \{[^}]*box-shadow: var\(--card-flag\), var\(--card-ring\)/,
    );
    expect(css).toMatch(/\.piece-card\.over \{\s*--card-flag:[^}]*\}/);
    expect(css).not.toMatch(/\.piece-card\.over \{[^}]*\bbox-shadow:/);
    expect(css).toMatch(
      /\.object-row button\[aria-pressed='true'\][^{]*\{[^}]*background: var\(--accent\);[^}]*color: var\(--accent-ink\);/,
    );
  });

  it('styles links with the accent and clear hover and focus', () => {
    expect(css).toMatch(
      /\na \{[^}]*color: var\(--accent\);[^}]*text-decoration-line: underline;/,
    );
    expect(css).toMatch(/\na:hover \{[^}]*color: var\(--accent-hover\);/);
    expect(css).toMatch(/\na:focus-visible \{/);
  });

  it('keeps status banner buttons readable', () => {
    const banner = (kind: string) =>
      css.match(
        new RegExp(
          `\\.status\\[data-kind='${kind}'\\] \\{\\s*background: (#[0-9a-f]{6});`,
        ),
      )![1]!;
    const shade = (hex: string, share: number) =>
      '#' +
      [1, 3, 5]
        .map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - share)))
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('');
    const shares = [
      ...css.matchAll(
        /\.status button(?::hover,\n\.status button:active)? \{[^}]*background: rgb\(0 0 0 \/ (\d+)%\);/g,
      ),
    ].map((m) => Number(m[1]) / 100);
    expect(shares).toHaveLength(2);
    for (const kind of ['error', 'overuse']) {
      for (const share of shares) {
        expect(
          contrast('#f7f1e6', shade(banner(kind), share)),
          kind,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('theme sync', () => {
  it('updates the browser bar color with the theme', () => {
    applyTheme('dusk', false);
    const meta = () =>
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    expect(meta()?.content).toBe(THEME_COLORS.dusk);
    applyTheme('warm', false);
    expect(meta()?.content).toBe(THEME_COLORS.warm);
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
  });

  it('colors the 3D background and fog for the theme, at start and on a switch', async () => {
    applyTheme('dusk', false);
    const view = new TrackView3D(document.createElement('canvas'));
    expect(view.backgroundColor()).toBe(SCENE_BACKGROUNDS.dusk);
    applyTheme('warm', false);
    await Promise.resolve();
    expect(view.backgroundColor()).toBe(SCENE_BACKGROUNDS.warm);
    applyTheme('dusk', false);
    await Promise.resolve();
    expect(view.backgroundColor()).toBe(SCENE_BACKGROUNDS.dusk);
    view.dispose();
    applyTheme('warm', false);
    await Promise.resolve();
    expect(view.backgroundColor()).toBe(SCENE_BACKGROUNDS.dusk);
  });

  it('colors the 3D floor for the theme, at start and on a switch', async () => {
    const floorColor = (view: TrackView3D) =>
      (
        view.scene.getObjectByName('floor')!.children[0] as THREE.Mesh<
          THREE.BufferGeometry,
          THREE.MeshBasicMaterial
        >
      ).material.color.getHex();
    expect(FLOOR_COLORS.dusk).not.toBe(FLOOR_COLORS.warm);
    applyTheme('dusk', false);
    const view = new TrackView3D(document.createElement('canvas'));
    view.render(emptyLayout('Floor'), []);
    expect(floorColor(view)).toBe(FLOOR_COLORS.dusk);
    applyTheme('warm', false);
    await Promise.resolve();
    expect(floorColor(view)).toBe(FLOOR_COLORS.warm);
    applyTheme('dusk', false);
    await Promise.resolve();
    expect(floorColor(view)).toBe(FLOOR_COLORS.dusk);
    view.dispose();
    applyTheme('warm', false);
  });
});

describe('editor', () => {
  let app: EditorRuntime;
  const find = <T extends HTMLElement>(selector: string): T => {
    const node = app.root.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);
    return node;
  };
  const click = (action: string) => find(`[data-action="${action}"]`).click();
  const key = (name: string, target: EventTarget = document.body) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  const nameOf = (node: HTMLElement) =>
    node.getAttribute('aria-label') ?? node.textContent;

  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    app = await EditorRuntime.create(root);
    app.start();
    return () => vi.unstubAllGlobals();
  });

  it('opens a fresh visit on the running sample with a welcome card', () => {
    expect(app.layout().name).toBe('Over and under');
    expect(app.playing).toBe(true);
    expect(app.selectedId).toBeNull();
    expect(app.trains.length).toBeGreaterThan(0);
    const card = find('[data-onboarding]');
    expect(card.classList.contains('hidden')).toBe(false);
    for (const topic of ['Place track', 'Run trains', '2D / 3D', 'Load a set']) {
      expect(card.textContent).toContain(topic);
    }
    click('dismiss-onboarding');
    expect(card.classList.contains('hidden')).toBe(true);
    expect(loadPrefs().dismissedOnboarding).toBe(true);
    click('show-welcome');
    expect(card.classList.contains('hidden')).toBe(false);
  });

  it('gives every train button and switch button its own name', async () => {
    await app.commit({
      ...app.workspace,
      layouts: [
        {
          ...app.layout(),
          pieces: [
            ...app.layout().pieces,
            makePlacedPiece('switch_left', { id: 'sw', x: 0, y: 0 }),
          ],
        },
      ],
    });
    app.selectedId = 'sw';
    app.drawUi();
    const names = [
      ...app.root.querySelectorAll<HTMLElement>(
        '[data-action="toggle-switch"], [data-action="reverse-train"], [data-action="remove-train"], [data-action="uncouple-train"], [data-action="toggle-train-options"]',
      ),
    ].map(nameOf);
    expect(names).toHaveLength(11);
    expect(new Set(names).size).toBe(11);
    expect(names).toEqual(
      expect.arrayContaining([
        'Reverse Blue train',
        'Remove Blue train',
        'Reverse Green train',
        'Remove Green train',
        'Uncouple last car of Blue train',
        'Uncouple last car of Green train',
        'Options for Blue train',
        'Options for Green train',
      ]),
    );
  });

  it('opens and closes the shortcuts panel with ? and lists every shortcut', () => {
    const help = find<HTMLDialogElement>('[data-help]');
    key('?');
    expect(help.open).toBe(true);
    for (const row of SHORTCUTS) expect(help.textContent).toContain(row.action);
    const pieces = app.layout().pieces.length;
    app.selectedId = app.layout().pieces[0]!.id;
    key('Delete');
    expect(app.layout().pieces).toHaveLength(pieces);
    key('?');
    expect(help.open).toBe(false);
    key('Delete');
    expect(app.layout().pieces).toHaveLength(pieces - 1);
  });

  it('explains an empty Owned only palette and clears its filters', () => {
    const filters = find('.filters');
    expect(filters.getAttribute('role')).toBe('group');
    expect(filters.getAttribute('aria-label')).toBe('Piece filters');
    expect(find('.palette-controls').contains(app.ui.searchInput)).toBe(true);
    const owned = find<HTMLInputElement>('[data-owned-only]');
    owned.checked = true;
    owned.dispatchEvent(new Event('change', { bubbles: true }));
    app.ui.searchInput.value = 'no such piece anywhere';
    app.ui.searchInput.dispatchEvent(new Event('input'));
    const palette = find('[data-palette]');
    expect(palette.querySelector('[data-type]')).toBeNull();
    expect(palette.textContent).toContain('No owned pieces match.');
    click('clear-palette-filters');
    expect(app.ui.getPaletteQuery()).toEqual({
      search: '',
      category: 'all',
      ownedOnly: false,
    });
    expect(app.ui.searchInput.value).toBe('');
    expect(owned.checked).toBe(false);
    expect(palette.querySelectorAll('[data-type]').length).toBeGreaterThan(0);
    expect(document.activeElement).toBe(app.ui.searchInput);
  });

  it('leaves Space to a focused button', () => {
    key(' ', find('[data-action="undo"]'));
    expect(app.playing).toBe(true);
    key(' ');
    expect(app.playing).toBe(false);
  });

  it('adds a set from the picker, and marks the unconfirmed ones', () => {
    const before = quantityOf(app.workspace.collection, 'curve_large');
    click('open-sets');
    expect(app.ui.setsDialog.open).toBe(true);
    const row = find('[data-set-list] [data-set-row="hape.e3777"]');
    expect(row.querySelector('.unconfirmed')!.textContent).toBe(
      `Unconfirmed ${getCatalogSet('hape.e3777')!.notes}`,
    );
    expect(find('[data-set-row="brio.33773"]').querySelector('.badge')).toBeNull();
    row.querySelector('button')!.click();
    expect(quantityOf(app.workspace.collection, 'curve_large')).toBe(before + 4);
    expect(app.ui.setsDialog.querySelector('[data-set-report]')!.textContent).toContain(
      'Added Curve Four-Pack',
    );
    expect(app.history.canUndo).toBe(true);
  });

  it('opens a ready-made layout as a new one and keeps the others', async () => {
    const before = app.workspace.layouts.length;
    const old = app.layout().id;
    const dialogIn = () =>
      app.root.querySelector<HTMLDialogElement>('[data-ready-layouts]');
    click('open-ready-layouts');
    await vi.waitFor(() => expect(dialogIn()?.open).toBe(true));
    expect(dialogIn()!.querySelectorAll('[data-ready-layout]')).toHaveLength(
      READY_LAYOUTS.length,
    );
    const groups = [...dialogIn()!.querySelectorAll('section')].map((section) => [
      section.querySelector('h3')!.textContent,
      section.querySelectorAll('a').length,
    ]);
    const official = READY_LAYOUTS.filter((item) => item.group === 'official-set');
    expect(groups).toEqual([
      ['Official set layouts', official.length],
      ['Destination layouts', 0],
    ]);
    expect(
      find('[data-ready-layout="official-lillabo-eight"] a').getAttribute('href'),
    ).toContain('https://www.ikea.com/');
    const card = find('[data-ready-layout="engine-shed-yard"]');
    expect(card.textContent).toContain('Pieces to add: 2 engine shed tracks.');
    expect(card.querySelector('.suggest-preview svg')).not.toBeNull();
    card.querySelector('button')!.click();
    await vi.waitFor(() =>
      expect(app.layout().name).toBe('Classic Sodor engine shed yard'),
    );
    expect(dialogIn()).toBeNull();
    expect(app.workspace.layouts).toHaveLength(before + 1);
    expect(app.workspace.layouts.some((layout) => layout.id === old)).toBe(true);
    expect(app.trains).toHaveLength(1);
  });

  it('shows the unconfirmed reason in a collection search and after a paste', () => {
    click('open-collection');
    app.productSearch = 'e3777';
    app.drawUi();
    const note = getCatalogSet('hape.e3777')!.notes;
    expect(find('[data-products] .unconfirmed').textContent).toContain(note);
    app.ui.pasteBox.value = 'E3777';
    click('import-paste');
    expect(find('[data-paste-report] .unconfirmed').textContent).toContain(note);
  });

  it('adds an undo when a piece is dragged, not when it is selected', () => {
    const { canvas } = app.ui;
    canvas.setPointerCapture = () => undefined;
    const piece = app.layout().pieces[0]!;
    const pointer = (type: string, dx: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          clientX: piece.x + dx,
          clientY: piece.y,
          bubbles: true,
        }),
      );
    pointer('pointerdown', 0);
    pointer('pointerup', 0);
    expect(app.history.canUndo).toBe(false);
    pointer('pointerdown', 0);
    pointer('pointermove', 500);
    pointer('pointermove', 510);
    pointer('pointerup', 510);
    expect(app.history.canUndo).toBe(true);
  });

  it('takes pointer jitter on a piece as a tap', () => {
    const { canvas } = app.ui;
    canvas.setPointerCapture = () => undefined;
    const piece = app.layout().pieces[0]!;
    const pointer = (type: string, dx: number, dy: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          clientX: piece.x + dx - 100,
          clientY: piece.y + dy - 100,
          bubbles: true,
        }),
      );
    const before = structuredClone(app.layout().pieces);
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 102, 102);
    pointer('pointermove', 98, 101);
    pointer('pointerup', 98, 101);
    expect(app.layout().pieces).toEqual(before);
    expect(app.history.canUndo).toBe(false);
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 100, 104);
    pointer('pointerup', 100, 104);
    expect(app.history.canUndo).toBe(true);
  });

  it('returns focus to the menu button after a menu command', async () => {
    const toggle = find('[aria-controls="layout-menu"]');
    const choose = (action: string) => {
      toggle.click();
      const item = find(`#layout-menu [data-action="${action}"]`);
      item.focus();
      item.click();
    };
    choose('dup-layout');
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await vi.waitFor(() => expect(app.workspace.layouts).toHaveLength(2));
    // The dialog gives focus back to whatever had it when it opened.
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    let opener: Element | null = null;
    showModal.mockImplementation(() => {
      opener = document.activeElement;
    });
    choose('new');
    showModal.mockRestore();
    expect(opener).toBe(toggle);
  });

  it('closes the welcome card with Escape, after any placement', () => {
    const card = find('[data-onboarding]');
    const hidden = () => card.classList.contains('hidden');
    expect(card.compareDocumentPosition(find('.topbar'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    app.placingTypeId = 'straight_long';
    key('Escape');
    expect(app.placingTypeId).toBeNull();
    expect(hidden()).toBe(false);
    key('Escape');
    expect(hidden()).toBe(true);
    expect(loadPrefs().dismissedOnboarding).toBe(true);
    expect(document.activeElement).toBe(app.ui.canvas);
    click('show-welcome');
    expect(document.activeElement).toBe(card);
    expect(card.textContent).not.toContain('sample');
  });

  it('keeps a dismissed card away on the next visit', async () => {
    savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    app = await EditorRuntime.create(root);
    app.start();
    expect(find('[data-onboarding]').classList.contains('hidden')).toBe(true);
  });
});

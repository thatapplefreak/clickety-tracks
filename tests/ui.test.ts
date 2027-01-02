import { describe, expect, it, vi } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import { createWorkspace } from '../src/layout/document';
import { defaultCollection } from '../src/layout/collection';
import { buildOvalLayout } from '../src/layout/samples';
import { EditorHistory } from '../src/ui/history';
import {
  addLayout,
  addTrain,
  deleteLayout,
  duplicateLayout,
  removeTrain,
  renameLayout,
  setTableSize,
} from '../src/ui/layout-ops';
import { overuseWarnings, paletteRows } from '../src/ui/palette-model';
import { pinchRotateDelta, pinchSample, pinchZoomFactor } from '../src/ui/gestures';
import { isRedoShortcut, isUndoShortcut } from '../src/ui/shortcuts';
import { thumbMarkupSummary } from '../src/ui/thumbs';
import { loadPrefs, savePrefs, DEFAULT_PREFS } from '../src/ui/prefs';
import { clampTrainSpeed, snapRotation } from '../src/ui/train-speed';
import { stepTrains } from '../src/train/sim';
import { createTrainsOnLayout, PathHistory } from '../src/train/follower';

describe('palette model', () => {
  it('filters by search, category, and owned count', () => {
    const layout = buildOvalLayout();
    const collection = defaultCollection();
    const curves = paletteRows(layout, collection, {
      search: 'curve',
      category: 'curve',
      ownedOnly: true,
    });
    expect(curves.every((row) => row.piece.category === 'curve')).toBe(true);
    expect(curves.some((row) => row.piece.id === 'curve_large')).toBe(true);
    const none = paletteRows(layout, collection, {
      search: 'no-such-piece',
      category: 'all',
      ownedOnly: false,
    });
    expect(none).toHaveLength(0);
  });

  it('warns when a layout uses more pieces than the collection owns', () => {
    const layout = buildOvalLayout();
    const collection = defaultCollection();
    collection.products = collection.products.map((product) =>
      product.typeId === 'curve_large' ? { ...product, quantity: 1 } : product,
    );
    const warnings = overuseWarnings(layout, collection);
    expect(warnings.some((row) => row.piece.id === 'curve_large' && row.over)).toBe(true);
  });
});

describe('layout management', () => {
  it('creates, renames, duplicates, and deletes layouts', () => {
    let doc = createWorkspace(buildOvalLayout(), defaultCollection());
    doc = addLayout(doc, 'Yard');
    expect(doc.layouts).toHaveLength(2);
    expect(doc.layouts[1]!.name).toBe('Yard');
    doc = renameLayout(doc, doc.activeLayoutId, 'Harbor');
    expect(doc.layouts.find((item) => item.id === doc.activeLayoutId)!.name).toBe(
      'Harbor',
    );
    doc = duplicateLayout(doc, doc.activeLayoutId);
    expect(doc.layouts).toHaveLength(3);
    expect(doc.layouts[2]!.name).toBe('Harbor copy');
    doc = deleteLayout(doc, doc.activeLayoutId);
    expect(doc.layouts).toHaveLength(2);
  });

  it('clamps table size and edits the train list', () => {
    let doc = createWorkspace(buildOvalLayout(), defaultCollection());
    doc = setTableSize(doc, 100, 9000);
    const table = doc.layouts[0]!.table;
    expect(table.widthMm).toBe(400);
    expect(table.depthMm).toBe(4000);
    const before = doc.layouts[0]!.trains.length;
    doc = addTrain(doc);
    expect(doc.layouts[0]!.trains.length).toBe(before + 1);
    doc = removeTrain(doc);
    expect(doc.layouts[0]!.trains.length).toBe(before);
  });
});

describe('editor history', () => {
  it('undoes and redoes a layout snapshot', () => {
    const doc = createWorkspace(buildOvalLayout(), defaultCollection());
    const history = new EditorHistory();
    history.pushLayout(doc.layouts[0]!);
    const edited = {
      ...doc,
      layouts: [{ ...doc.layouts[0]!, pieces: [], connections: [] }],
    };
    const undone = history.undo(edited)!;
    expect(undone.layouts[0]!.pieces.length).toBe(12);
    const redone = history.redo(undone)!;
    expect(redone.layouts[0]!.pieces.length).toBe(0);
  });
});

describe('thumbnails and gestures', () => {
  it('reports peg and socket counts from catalog geometry', () => {
    const straight = thumbMarkupSummary(getPieceType('straight_long'));
    expect(straight.male).toBe(1);
    expect(straight.female).toBe(1);
    const adapter = thumbMarkupSummary(getPieceType('adapter_male_male'));
    expect(adapter.male).toBe(2);
    expect(listPieceTypes().length).toBeGreaterThan(10);
  });

  it('computes pinch zoom and rotation deltas', () => {
    const sample = pinchSample({ x: 0, y: 0 }, { x: 10, y: 0 });
    expect(sample.distance).toBe(10);
    expect(pinchZoomFactor(10, 20)).toBe(0.5);
    expect(pinchRotateDelta(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
  });
});

describe('prefs and shortcuts', () => {
  it('round-trips UI prefs through storage', () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
    };
    savePrefs(
      { ...DEFAULT_PREFS, theme: 'dusk', themeChosen: true, showHints: false },
      storage,
    );
    const loaded = loadPrefs(storage, 'warm');
    expect(loaded.theme).toBe('dusk');
    expect(loaded.themeChosen).toBe(true);
    expect(loaded.showHints).toBe(false);
    expect(loaded.dismissedOnboarding).toBe(false);
  });

  it('ignores a storage error when saving UI prefs', () => {
    const setItem = vi.fn(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });
    expect(() => savePrefs(DEFAULT_PREFS, { setItem })).not.toThrow();
    expect(setItem).toHaveBeenCalledOnce();
  });

  it('uses default preferences when reading localStorage throws', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const blocked = vi.fn(() => {
      throw new DOMException('Access is denied', 'SecurityError');
    });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: blocked,
    });
    try {
      expect(loadPrefs(undefined, 'warm')).toEqual(DEFAULT_PREFS);
      expect(() => savePrefs({ ...DEFAULT_PREFS, theme: 'dusk' })).not.toThrow();
      expect(blocked).toHaveBeenCalledTimes(2);
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  it('clamps per-train speed and snaps twist rotation', () => {
    expect(clampTrainSpeed(4)).toBe(20);
    expect(clampTrainSpeed(400)).toBe(240);
    expect(snapRotation(Math.PI / 5)).toBeCloseTo(Math.PI / 4);
  });

  it('steps a train at its own target speed', () => {
    const layout = buildOvalLayout();
    const trains = createTrainsOnLayout(layout).map((train, index) => ({
      ...train,
      speedMmS: index === 0 ? 40 : 160,
      targetSpeedMmS: index === 0 ? 40 : 160,
    }));
    const histories = trains.map((train) => {
      const history = new PathHistory();
      history.seed(layout, train);
      return history;
    });
    const before = trains.map((train) => train.distanceMm);
    const next = stepTrains(layout, trains, histories, 90 * 0.05, 0.05);
    const slow = Math.abs(next[0]!.distanceMm - before[0]!);
    const fast = Math.abs(next[1]!.distanceMm - before[1]!);
    expect(fast).toBeGreaterThan(slow);
  });

  it('recognizes undo and redo chords', () => {
    expect(
      isUndoShortcut({
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        key: 'z',
      } as KeyboardEvent),
    ).toBe(true);
    expect(
      isRedoShortcut({
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        key: 'z',
      } as KeyboardEvent),
    ).toBe(true);
  });
});

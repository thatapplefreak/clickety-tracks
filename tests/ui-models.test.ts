import { describe, expect, it } from 'vitest';
import { getCatalogSet, listCatalogSets } from '../src/catalog/api';
import { spawnTrains } from '../src/editor/session';
import { defaultCollection, quantityOf } from '../src/layout/collection';
import { stepSimulation } from '../src/train/sim';
import {
  PASTE_EXAMPLE,
  addCatalogSet,
  matchPaste,
  setRows,
} from '../src/ui/collection-model';
import { createFirstRunWorkspace } from '../src/ui/first-run';
import { DEFAULT_PREFS, togglePanel, visiblePanels } from '../src/ui/prefs';
import { validateEditorLayout } from '../src/ui/validation';

describe('first run', () => {
  it('shows a clean sample that uses only owned pieces', () => {
    const doc = createFirstRunWorkspace();
    const layout = doc.layouts[0]!;
    expect(layout.pieces.length).toBeGreaterThan(15);
    expect(layout.objects.slice(0, 2).map((item) => item.name)).toEqual([
      'Station',
      'Stop',
    ]);
    expect(validateEditorLayout(layout, doc.collection)).toEqual([]);
  });

  it('runs both trains for three minutes without a wreck', () => {
    let layout = createFirstRunWorkspace().layouts[0]!;
    let { trains } = spawnTrains(layout);
    const { histories } = spawnTrains(layout);
    expect(trains).toHaveLength(2);
    for (let i = 0; i < 180 * 20; i += 1) {
      const step = stepSimulation(
        layout,
        trains.map((train) => ({ ...train, targetSpeedMmS: 90 })),
        histories,
        90 / 20,
        1 / 20,
      );
      expect(step.events).toEqual([]);
      ({ layout, trains } = step);
    }
  });
});

describe('boxed sets', () => {
  it('carries the note of every unconfirmed set and no other', () => {
    const rows = setRows();
    expect(rows).toHaveLength(listCatalogSets().length);
    for (const row of rows) {
      const set = getCatalogSet(row.setId)!;
      expect(row.unconfirmedNote).toBe(set.unconfirmed ? set.notes : undefined);
    }
    expect(rows.some((row) => row.unconfirmedNote)).toBe(true);
  });

  it('searches by maker, name, and item number together', () => {
    expect(setRows('hape e3777').map((row) => row.setId)).toEqual(['hape.e3777']);
    expect(setRows('zzzz')).toEqual([]);
  });

  it('adds on top of what is owned', () => {
    const before = defaultCollection();
    const once = addCatalogSet(before, 'brio.33773');
    const twice = addCatalogSet(once, 'brio.33773');
    const count = (collection: typeof before) => quantityOf(collection, 'curve_large');
    expect(count(once) - count(before)).toBe(12);
    expect(count(twice) - count(before)).toBe(24);
  });
});

describe('paste example', () => {
  it('matches every line it suggests', () => {
    const result = matchPaste(PASTE_EXAMPLE);
    expect(result.unmatched).toEqual([]);
    expect(result.matched).toHaveLength(3);
  });
});

describe('panels', () => {
  const both = { ...DEFAULT_PREFS, leftOpen: true, rightOpen: true };

  it('shows one panel at a time when narrow', () => {
    expect(visiblePanels(both, false)).toEqual({ left: true, right: true });
    expect(visiblePanels(both, true)).toEqual({ left: true, right: false });
    const inspect = togglePanel(both, 'right', true);
    expect(visiblePanels(inspect, true)).toEqual({ left: false, right: true });
    const pieces = togglePanel(inspect, 'left', true);
    expect(visiblePanels(pieces, true)).toEqual({ left: true, right: false });
    expect(visiblePanels(togglePanel(pieces, 'left', true), true)).toEqual({
      left: false,
      right: false,
    });
  });

  it('closes the panel on show when narrow, without showing the other', () => {
    const closed = togglePanel(both, 'left', true);
    expect(visiblePanels(closed, true)).toEqual({ left: false, right: false });
    expect(visiblePanels(togglePanel(closed, 'right', true), true)).toEqual({
      left: false,
      right: true,
    });
  });

  it('toggles each panel alone when wide', () => {
    expect(togglePanel(both, 'left', false)).toMatchObject({
      leftOpen: false,
      rightOpen: true,
    });
  });
});

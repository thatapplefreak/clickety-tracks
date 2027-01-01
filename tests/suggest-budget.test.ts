import { describe, expect, it } from 'vitest';
import { defaultCollection } from '../src/layout/collection';
import { validateLayout } from '../src/layout/validate';
import { inventoryFromCollection, layoutIsValid, suggestLayouts } from '../src/suggest';
import { buildHill } from '../src/suggest/motifs';
import { createIdFactory } from '../src/suggest/rng';
import { repairAndPack } from '../src/suggest/search';

const LARGE_TABLE = { widthMm: 1400, depthMm: 1000 };

describe('short time budgets', () => {
  it.each([10, 30])('still returns valid layouts within %i ms', (timeBudgetMs) => {
    const owned = inventoryFromCollection(defaultCollection());
    const layouts = suggestLayouts(defaultCollection(), { seed: 1, timeBudgetMs });
    expect(layouts.length).toBeGreaterThanOrEqual(1);
    for (const item of layouts) expect(layoutIsValid(item.layout, owned)).toBe(true);
  });

  it('keeps every layout when the deadline has already passed', () => {
    const owned = inventoryFromCollection(defaultCollection());
    const ids = { next: createIdFactory(1) };
    const motif = buildHill(owned, LARGE_TABLE, ids, 0)!;
    const kept = repairAndPack([motif, motif], owned, LARGE_TABLE, ids, 0, true);
    expect(kept).toEqual([motif, motif]);
  });
});

describe('elevated track support', () => {
  it('suggests nothing that Checks would flag', () => {
    const owned = inventoryFromCollection(defaultCollection());
    for (const inventory of [owned, { ...owned, riser_64: 2 }]) {
      const layouts = suggestLayouts(inventory, {
        seed: 1,
        table: { widthMm: 2400, depthMm: 1600 },
        timeBudgetMs: 400,
        maxResults: 40,
      });
      expect(layouts.some((item) => item.features.hills > 0)).toBe(true);
      for (const item of layouts) expect(validateLayout(item.layout)).toEqual([]);
    }
  }, 20_000);

  it('puts the level part of a hill on risers, and skips it without them', () => {
    const owned = inventoryFromCollection(defaultCollection());
    const table = { widthMm: 2400, depthMm: 1600 };
    const ids = { next: createIdFactory(1) };
    expect(buildHill(owned, table, ids, 2)).toBeNull();
    const hill = buildHill({ ...owned, riser_64: 2 }, table, ids, 2);
    const risers = hill?.layout.pieces.filter((piece) => piece.typeId === 'riser_64');
    expect(risers).toHaveLength(2);
    expect(validateLayout(hill!.layout)).toEqual([]);
  });
});

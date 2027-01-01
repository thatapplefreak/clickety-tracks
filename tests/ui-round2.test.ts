import { describe, expect, it } from 'vitest';
import { defaultCollection } from '../src/layout/collection';
import { buildOvalLayout } from '../src/layout/samples';
import { makePlacedPiece } from '../src/layout/piece';
import {
  applyPasteMatches,
  matchPaste,
  parseCollectionPaste,
  productRows,
  setCatalogQuantity,
} from '../src/ui/collection-model';
import { runSuggestions } from '../src/ui/suggest-view';
import { validateEditorLayout } from '../src/ui/validation';
import { wreckAlert } from '../src/ui/wreck-alerts';
import { createWorkspace } from '../src/layout/document';
import { createTrainsOnLayout } from '../src/train/follower';

describe('collection by product', () => {
  it('parses quantities and keeps unmatched lines', () => {
    const lines = parseCollectionPaste(
      '12 long straight\nnot a real piece xyz\n2 x curve',
    );
    expect(lines.map((line) => line.quantity)).toEqual([12, 1, 2]);
    const result = matchPaste('12 long straight\nzzzz unmatched widget');
    expect(result.matched.length).toBeGreaterThan(0);
    expect(result.unmatched.some((item) => item.line.raw.includes('zzzz'))).toBe(true);
  });

  it('stores a catalog product quantity and lists it', () => {
    const collection = setCatalogQuantity(defaultCollection(), 'brio.33341', 4);
    const rows = productRows(collection);
    expect(rows.some((row) => row.productId === 'brio.33341' && row.quantity === 4)).toBe(
      true,
    );
    const applied = applyPasteMatches(
      collection,
      matchPaste('3 medium straight').matched,
      'add',
    );
    const again = applyPasteMatches(
      applied,
      matchPaste('2 medium straight').matched,
      'add',
    );
    const medium = again.products.find(
      (product) => product.variant === 'catalog' && product.typeId === 'straight_medium',
    );
    expect(medium?.quantity).toBe(5);
    expect(applied.products.some((product) => product.variant === 'catalog')).toBe(true);
  });
});

describe('validation overlay issues', () => {
  it('flags an open end and a shortfall', () => {
    const layout = buildOvalLayout();
    layout.pieces = [makePlacedPiece('straight_long', { x: 0, y: 0 })];
    layout.connections = [];
    const collection = defaultCollection();
    collection.products = collection.products.map((product) =>
      product.typeId === 'straight_long' ? { ...product, quantity: 0 } : product,
    );
    const issues = validateEditorLayout(layout, collection);
    expect(issues.some((issue) => issue.code === 'open')).toBe(true);
    expect(issues.some((issue) => issue.code === 'shortfall')).toBe(true);
  });

  it('flags a piece outside the table', () => {
    const layout = buildOvalLayout();
    layout.pieces = [makePlacedPiece('straight_long', { x: 5000, y: 0 })];
    layout.connections = [];
    const issues = validateEditorLayout(layout, defaultCollection());
    expect(issues.some((issue) => issue.code === 'off-table')).toBe(true);
  });
});

describe('suggestions and wreck alerts', () => {
  it('returns ranked layouts for the default collection', () => {
    const workspace = createWorkspace(buildOvalLayout());
    const result = runSuggestions(
      workspace.collection,
      { widthMm: 1200, depthMm: 800 },
      {
        loops: 1,
        figure8s: 1,
        hills: 1,
        destinations: 1,
        switches: 1,
        pieceUsage: 1,
        simplicity: 0.45,
      },
    );
    expect(result.layouts.length).toBeGreaterThan(0);
    expect(result.layouts[0]?.breakdown.total).toBeGreaterThan(0);
  });

  it('spaces re-railed trains onto different pieces', () => {
    const layout = buildOvalLayout();
    const placed = createTrainsOnLayout(layout);
    expect(placed.length).toBeGreaterThan(1);
    expect(placed[0]?.pieceId).not.toBe(placed[1]?.pieceId);
  });

  it('describes a derail event', () => {
    expect(
      wreckAlert([
        {
          type: 'derail',
          trainId: 't1',
          speedMmS: 80,
          direction: 1,
          impact: { x: 0, y: 0, z: 0, heading: 0 },
        },
      ]),
    ).toMatch(/derailed/);
  });
});

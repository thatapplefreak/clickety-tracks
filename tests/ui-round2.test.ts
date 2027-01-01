import { describe, expect, it, vi } from 'vitest';
import { defaultCollection, quantityOf } from '../src/layout/collection';
import { buildOvalLayout } from '../src/layout/samples';
import { makePlacedPiece } from '../src/layout/piece';
import {
  addGenericPieces,
  applyPasteMatches,
  genericOwned,
  matchPaste,
  parseCollectionPaste,
  productRows,
  setCatalogQuantity,
  unmatchedPasteText,
} from '../src/ui/collection-model';
import { runSuggestions, suggestionFit } from '../src/ui/suggest-view';
import {
  createLayoutValidator,
  issueLabel,
  validateEditorLayout,
} from '../src/ui/validation';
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

describe('paste quantities', () => {
  const parse = (text: string) => {
    const row = matchPaste(text).matched[0];
    return [row?.line.quantity, row?.match.typeId];
  };

  it('keeps a leading number that belongs to the piece name', () => {
    expect(parse('8 inch straight')).toEqual([1, 'straight_8in']);
    expect(parse('2 8 inch straight')).toEqual([2, 'straight_8in']);
    expect(parse('3 x 8 inch straight')).toEqual([3, 'straight_8in']);
  });

  it('reads leading counts up to three digits', () => {
    expect(parse('12 long straight')).toEqual([12, 'straight_long']);
    expect(parse('120 long straight')).toEqual([120, 'straight_long']);
    expect(parse('100 small curve')).toEqual([100, 'curve_small']);
    expect(parse('3 BRIO 33341')).toEqual([3, 'straight_long']);
    expect(parse('long straight x 150')).toEqual([150, 'straight_long']);
  });

  it('leaves only unmatched lines to paste again', () => {
    const result = matchPaste('12 long straight\n5 zzzz widget\n# note\nqqqq');
    expect(unmatchedPasteText(result.unmatched)).toBe('5 zzzz widget\nqqqq');
    expect(unmatchedPasteText(matchPaste('12 long straight').unmatched)).toBe('');
  });
});

describe('paste lists and sets', () => {
  it('splits comma lists and keeps the part that did not match', () => {
    const result = matchPaste('4x large curve, 2 brio switch\n# a note, with a comma');
    expect(result.matched.map((row) => row.line.quantity)).toEqual([4]);
    expect(unmatchedPasteText(result.unmatched)).toBe('2 brio switch');
    const both = matchPaste('4x large curve, 2 BRIO 33341');
    expect(both.matched.map((row) => row.line.quantity)).toEqual([4, 2]);
  });

  it('expands a set number into all of its pieces', () => {
    const empty = { revision: 1, products: [] };
    const { matched } = matchPaste('2 x 33773');
    expect(matched[0]?.setId).toBe('brio.33773');
    const once = applyPasteMatches(empty, matched, 'add');
    expect(quantityOf(once, 'curve_large')).toBe(24);
    expect(quantityOf(once, 'straight_long')).toBe(4);
    expect(quantityOf(once, 'ramp_ascending')).toBe(4);
    expect(quantityOf(once, 'tunnel_straight')).toBe(2);
    expect(quantityOf(applyPasteMatches(once, matched, 'add'), 'curve_large')).toBe(48);
  });
});

describe('generic quantities', () => {
  it('creates a generic entry when a match has none', () => {
    const collection = { revision: 1, products: [] };
    const matches = matchPaste('100 small curve').matched;
    expect(matches[0]?.match.productId).toBeUndefined();
    const once = applyPasteMatches(collection, matches, 'add');
    expect(genericOwned(once, 'curve_small')).toBe(100);
    const twice = applyPasteMatches(once, matches, 'add');
    expect(twice.products).toHaveLength(1);
    expect(genericOwned(twice, 'curve_small')).toBe(200);
  });

  it('adds unlock pieces without counting branded ones twice', () => {
    const branded = setCatalogQuantity(defaultCollection(), 'brio.33341', 4);
    const before = quantityOf(branded, 'straight_long');
    const after = addGenericPieces(branded, [{ typeId: 'straight_long', quantity: 2 }]);
    expect(quantityOf(after, 'straight_long')).toBe(before + 2);
    expect(genericOwned(after, 'straight_long')).toBe(
      genericOwned(branded, 'straight_long') + 2,
    );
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

  it('labels shortfall issues in plain words', () => {
    expect(issueLabel('shortfall')).toBe('Not enough owned');
  });

  it('validates again only when the layout or collection changes', () => {
    const check = vi.fn(validateEditorLayout);
    const validate = createLayoutValidator(check);
    const layout = buildOvalLayout();
    const collection = defaultCollection();
    const first = validate(layout, collection);
    expect(validate(layout, collection)).toBe(first);
    expect(check).toHaveBeenCalledTimes(1);
    validate({ ...layout, pieces: layout.pieces.slice(1) }, collection);
    expect(check).toHaveBeenCalledTimes(2);
    validate(layout, { ...collection });
    expect(check).toHaveBeenCalledTimes(3);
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

  it('keeps the starter oval on its 1200x800 table', () => {
    const layout = buildOvalLayout();
    expect(layout.table).toEqual({ widthMm: 1200, depthMm: 800 });
    expect(validateEditorLayout(layout, defaultCollection())).toEqual([]);
    expect(suggestionFit(layout, layout.table).fits).toBe(true);
  });

  it('keeps the current table when a suggestion fits and says so when not', () => {
    const layout = {
      ...buildOvalLayout(),
      table: { widthMm: 2000, depthMm: 1000 },
    };
    const roomy = suggestionFit(layout, { widthMm: 1200, depthMm: 800 });
    expect(roomy.table).toEqual({ widthMm: 1200, depthMm: 800 });
    const tight = suggestionFit(layout, { widthMm: 500, depthMm: 1200 });
    expect(tight.fits).toBe(false);
    expect(tight.table).toEqual({ widthMm: 2000, depthMm: 1200 });
    expect(tight.note).toMatch(/Does not fit your 500×1200 mm table/);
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

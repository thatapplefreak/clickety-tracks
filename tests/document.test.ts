import { describe, expect, it } from 'vitest';
import {
  addQuantity,
  defaultCollection,
  quantityOf,
  usageRows,
} from '../src/layout/collection';
import {
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';

describe('workspace document', () => {
  it('round-trips collection and layout JSON', () => {
    const workspace = createWorkspace(buildOvalLayout(), defaultCollection());
    const parsed = parseWorkspace(JSON.parse(serializeWorkspace(workspace)) as unknown);
    expect(parsed.layout.pieces).toHaveLength(12);
    expect(parsed.layout.connections).toHaveLength(12);
    expect(quantityOf(parsed.collection, 'curve_large')).toBe(24);
  });

  it('reports used versus owned counts', () => {
    const layout = buildOvalLayout();
    const rows = usageRows(defaultCollection(), layout);
    const curves = rows.find((row) => row.typeId === 'curve_large')!;
    const longs = rows.find((row) => row.typeId === 'straight_long')!;
    expect(curves.used).toBe(8);
    expect(longs.used).toBe(4);
    expect(curves.owned).toBeGreaterThanOrEqual(curves.used);
  });

  it('adds to a collection quantity', () => {
    const next = addQuantity(defaultCollection(), 'crossing', 3);
    expect(quantityOf(next, 'crossing')).toBe(5);
  });
});
